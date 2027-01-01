// Voix radio / caserne : les noms d'engins sont épelés une lettre à la fois (« Vé. Èsse. Aa. Vé. »), le reste est lu normalement.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.window ||= { addEventListener() {} };
globalThis.localStorage ||= mem; globalThis.sessionStorage ||= mem;
const { speakable } = await import('../public/js/radiovoice.js');
const { parseVocal } = await import('../public/js/voice.js');
const pieces = (s) => parseVocal(speakable(s)).filter((x) => x.kind === 'say').map((x) => x.text);

test('VSAV, FPT, VTU : chaque lettre dite seule', () => {
  assert.deepEqual(pieces('Départ VSAV 1.').slice(0, 5), ['Départ.', 'Vé.', 'Èsse.', 'Aa.', 'Vé.']);
  assert.deepEqual(pieces('Départ FPT 2, départ VTU 1.'), ['Départ.', 'Èffe.', 'Pé.', 'Té.', '2, départ.', 'Vé.', 'Té.', 'U.', '1.']);
});
test('le reste de la phrase est lu normalement', () => {
  assert.equal(speakable('SMUR demandé, malaise à Arles.'), 'smur demandé, malaise à Arles.');
  assert.match(speakable('Victime en PLS.'), /pé, èl, èss/); // sigle qui n'est pas un engin : épelé d'un seul trait comme avant
});
