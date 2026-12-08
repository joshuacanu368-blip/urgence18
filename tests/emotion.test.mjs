// Tests : les émotions changent la FAÇON de parler, jamais les informations données.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decorate } from '../public/js/emotion.js';

const words = (t) => t.toLowerCase().replace(/[^a-z0-9àâçéèêëîïôûùüÿ' ]/g, ' ').split(/\s+/).filter(Boolean);
const call = (stress, profile = 'panique', gender = 'f', annoyance = 0) => ({ stress, annoyance, caller: { profile, gender } });
const SRC = "C'est au 12 rue de la République à Arles. Il ne respire plus !";

test('les chiffres et noms propres sont conservés quelle que soit l\'émotion', () => {
  for (let i = 0; i < 300; i++) {
    for (const [c, mood] of [[call(95), {}], [call(60, 'homme', 'm', 80), { annoyed: true }], [call(55), { relieved: true }], [call(20, 'agee'), {}]]) {
      const { text, vocal } = decorate(c, SRC, mood);
      for (const w of ['12', 'république', 'arles', 'respire']) assert.ok(words(text).includes(w), `${w} absent de : ${text}`);
      assert.ok(!/\[/.test(text), `marque sonore visible dans le texte : ${text}`);
      assert.ok(vocal.replace(/\[\w+\]\s*/g, '').trim().length >= text.length - 1, 'la version parlée contient toute la réplique');
    }
  }
});

test('un appelant agacé soupire souvent', () => {
  let sighs = 0;
  for (let i = 0; i < 200; i++) if (/\[(soupir|tss)\]/.test(decorate(call(50, 'homme', 'm', 80), 'Je vous l\'ai déjà dit.', { annoyed: true }).vocal)) sighs++;
  assert.ok(sighs > 140, `seulement ${sighs}/200 soupirs`);
});

test('un appelant paniqué respire fort / inspire, un calme presque jamais', () => {
  let panic = 0, calm = 0;
  for (let i = 0; i < 200; i++) {
    if (/\[/.test(decorate(call(92), 'Venez vite. Il saigne beaucoup.', {}).vocal)) panic++;
    if (/\[/.test(decorate(call(15, 'calme', 'm'), 'Il saigne un peu.', {}).vocal)) calm++;
  }
  assert.ok(panic > 100, `panique : ${panic}/200`);
  assert.ok(calm < 40, `calme : ${calm}/200`);
});
