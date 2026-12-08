// Remplissage automatique de la fiche
import test from 'node:test';
import assert from 'node:assert/strict';
import { countFrom, fieldsFor } from '../public/js/autofill.js';

test('nombre de victimes compris dans la réponse', () => {
  assert.equal(countFrom('Il y a deux personnes dedans, le conducteur et un passager.'), '2');
  assert.equal(countFrom('Personne n\'est blessé, on est juste choqués.'), '0');
  assert.equal(countFrom('Il y a beaucoup de blessés… je sais pas combien… beaucoup.'), '5+');
  assert.equal(countFrom('Il y a au moins six ou sept blessés'), '7+');
  assert.equal(countFrom('Une seule personne.'), '1');
  assert.equal(countFrom('Je ne sais pas'), '');
});

test('étage, appartement, digicode et nom', () => {
  const call = { caller: { prenom: 'Lucie', nom: 'Martin' }, locDetails: { kind: 'logement', floor: 3, apt: '32', bat: 'B', code: '4512B', interphone: 'Durand' }, flags: {}, loc: {} };
  assert.deepEqual(fieldsFor(call, 'floor'), { etage: '3', appartement: '32 (bât. B)' });
  assert.deepEqual(fieldsFor(call, 'access'), { digicode: '4512B', interphone: 'Durand' });
  assert.deepEqual(fieldsFor(call, 'name'), { nom: 'Lucie Martin' });
  assert.deepEqual(fieldsFor(call, 'where', 'Au 12 rue…'), {}); // l'adresse reste à valider sur la carte
  assert.match(fieldsFor(call, 'conscious', 'Oui, il parle.')._info, /Conscience : Oui, il parle/);
});
