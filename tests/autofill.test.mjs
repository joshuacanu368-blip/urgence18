// Remplissage automatique de la fiche
import test from 'node:test';
import assert from 'node:assert/strict';
import { countFrom, fieldsFor, addressFields, applyFacts, autoFillState } from '../public/js/autofill.js';

test('mode « adresse seulement » : l\'adresse dite est recopiée, le reste non', () => {
  const call = {
    caller: { prenom: 'Lucie', nom: 'Martin' }, locDetails: { kind: 'logement', floor: 3, apt: '32', code: '4512B', interphone: 'Durand' }, flags: {}, loc: {},
    transcript: [{ who: 'op', text: 'Quelle est votre adresse ?' }, { who: 'caller', text: 'Euh… au 12 rue Gambetta, à Tarascon.' }],
    ticket: { adresse: '', commune: '', cp: '', etage: '', nom: '', infos: '' }, lastAnswer: { floor: 'Au 3e étage.' },
  };
  assert.deepEqual(addressFields(call), { adresse: '12 rue Gambetta', commune: 'Tarascon' });
  Object.assign(autoFillState, { enabled: true, mode: 'adresse' });
  globalThis.document ||= { getElementById: () => null };
  applyFacts(call, 'where');
  applyFacts(call, 'floor');
  applyFacts(call, 'name');
  assert.equal(call.ticket.adresse, '12 rue Gambetta');
  assert.equal(call.ticket.commune, 'Tarascon');
  assert.equal(call.ticket.etage, ''); // à noter soi-même
  assert.equal(call.ticket.nom, '');
  Object.assign(autoFillState, { mode: 'tout' });
  applyFacts(call, 'floor');
  assert.equal(call.ticket.etage, '3');
});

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
