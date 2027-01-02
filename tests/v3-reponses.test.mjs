// V3 : on répond à la question posée (radio et appelants), les lettres des engins sont dites une par une.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {};
globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, baseURI: 'https://exemple.fr/v3/' };

const { G } = await import('../v3/js/game.js');
const T = await import('../v3/js/radiotalk.js');
const { detectIntents } = await import('../v3/js/dialogue.js');
const { speakable } = await import('../v3/js/radiovoice.js');

function world() {
  G.stations = [{ id: 'a', nom: 'CS A', commune: 'Aurillac', service: 'pompiers', lat: 45, lon: 2, vehicleIds: [], history: [] }];
  const v = { id: 'VSAV 1 AUR', type: 'VSAV', station: 'a', status: 'intervention', callId: 'c1', pos: [45, 2], crew: ['Sgt Roux', 'Cap. Rey'], history: [] };
  G.vehicles = [v]; G.stations[0].vehicleIds = [v.id]; G.radio = [];
  G.calls = [{ id: 'c1', num: '1', caller: { phone: '0' }, ticket: { motif: 'Malaise' }, tpl: {}, v: { age: 62 }, loc: { lat: 45, lon: 2 }, location: { commune: 'Aurillac', voie: 'Rue X', lat: 45, lon: 2 }, renforts: [], engaged: [v.id], engageLog: [], flags: {}, radioIds: [], transcript: [], informed: new Set(), revealed: new Set(), onSceneAt: Date.now() - 60000, sceneEndAt: Date.now() + 300000, bilanText: 'Victime de 62 ans, consciente, douleur thoracique constrictive, ECG transmis.' }];
  return v;
}

test('radio : l\'équipe répond juste à la question, pas tout le bilan', () => {
  const v = world();
  assert.equal(T.answer(v, 'VSAV 1, quel âge a la victime ?'), 'Victime de 62 ans.');
  assert.equal(T.answer(v, 'VSAV 1, elle a mal où ?'), 'Douleur thoracique constrictive.');
  assert.match(T.answer(v, 'VSAV 1, elle respire ?'), /respire/);
  assert.match(T.answer(v, 'VSAV 1, quel est votre bilan ?'), /^Bilan : Victime de 62 ans, consciente/);
  assert.doesNotMatch(T.answer(v, 'VSAV 1, il y a un chien ?'), /«/); // plus de question répétée mot pour mot
});

test('appelant : une question = un sujet précis', () => {
  assert.deepEqual(detectIntents('Quelle couleur est la fumée ?').questions, ['smoke']);
  assert.deepEqual(detectIntents('Il est coincé dans la voiture ?').questions, ['trapped']);
  assert.deepEqual(detectIntents('Il respire et il saigne ?').questions, ['breathing', 'bleeding']);
});

test('radio : chaque lettre d\'un engin est dite seule', () => {
  assert.equal(speakable('VSAV 1 en route.'), 'Vé. Èsse. Ah. Vé. 1 en route.');
});
