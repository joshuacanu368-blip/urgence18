// Radio de la V3 : canaux, réponses des équipes, QR code et voix envoyée au téléphone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window ??= globalThis;
globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, baseURI: 'https://exemple.fr/v3/' };

const { G } = await import('../v3/js/game.js');
const C = await import('../v3/js/channels.js');
const T = await import('../v3/js/radiotalk.js');
const { qrMatrix } = await import('../v3/js/qr.js');
const L = await import('../v3/js/radiolink.js');
const { audioState } = await import('../v3/js/audio.js'); audioState.muted = true; // pas de son pendant les tests

function world() {
  G.stations = [{ id: 'a', nom: 'CS A', commune: 'Aurillac', service: 'pompiers', lat: 45, lon: 2, vehicleIds: [], history: [] }, { id: 'b', nom: 'CS B', commune: 'Vic', service: 'pompiers', lat: 45.1, lon: 2, vehicleIds: [], history: [] }];
  const v = (id, station = 'a', status = 'dispo') => ({ id, type: id.split(' ')[0], station, status, pos: [45, 2], crew: ['Sgt Roux', 'Cap. Rey'], history: [] });
  G.vehicles = [v('VSAV 1 AUR'), v('VSAV 1 VIC', 'b'), v('FPT 1 AUR'), v('FPT 2 AUR'), v('PS 1 AUR'), v('SMUR 1 AUR'), v('EPA 1 AUR')];
  for (const s of G.stations) s.vehicleIds = G.vehicles.filter((x) => x.station === s.id).map((x) => x.id);
  G.radio = []; G.calls = [];
  const call = { id: 'c1', num: '1', caller: { phone: '0' }, ticket: { motif: 'Feu' }, tpl: {}, loc: { lat: 45, lon: 2 }, location: { commune: 'Aurillac', voie: 'Rue X', lat: 45, lon: 2 }, renforts: [], engaged: ['FPT 1 AUR'], engageLog: [], flags: {}, radioIds: [], revealed: new Set() };
  G.calls.push(call);
  const f = G.vehicles[2]; f.callId = 'c1'; f.status = 'intervention';
  return { call, f };
}

test('canaux : commun = tout le monde, un canal par service, un canal par intervention', () => {
  const { f, call } = world();
  assert.equal(C.members(1).length, 7);
  assert.equal(C.channelOfVehicle(f), 5);
  assert.deepEqual(C.members(5).map((v) => v.id), ['FPT 1 AUR']);
  assert.equal(C.channelTitle(5), 'Feu');
  assert.ok(C.members(3).every((v) => v.type === 'PS')); assert.ok(C.members(4).every((v) => v.type === 'SMUR'));
  call.closedAt = 1; f.status = 'retour';
  assert.equal(C.channelOfVehicle(f), 2); assert.equal(C.callOnChannel(5), null);
});

test('on reconnaît l\'équipe appelée, même épelée ou en lettres', () => {
  world();
  assert.equal(T.addressee('FPT 1 de CTA, faites-moi un bilan', 1).unit.id, 'FPT 1 AUR');
  assert.equal(T.addressee('F P T deux de CTA', 1).unit.id, 'FPT 2 AUR');
  assert.equal(T.addressee('VSAV un de Vic, votre position ?', 1).unit.id, 'VSAV 1 VIC');
  assert.equal(T.addressee('la patrouille, vous me recevez ?', 1).unit.id, 'PS 1 AUR');
  assert.equal(T.addressee('Je vous envoie une échelle', 1).called, false);
  assert.equal(T.addressee('VSAV 9, répondez', 1).unit, null);
});

test('réponses : bilan, position, essai, accusé de réception', () => {
  const { f, call } = world();
  assert.match(T.answer(f, 'FPT 1, votre position ?'), /sur les lieux.*Rue X.*Aurillac/);
  assert.match(T.answer(f, 'Faites-moi un bilan'), /dès que possible/);
  call.bilanText = 'Feu éteint.'; assert.match(T.answer(f, 'Quel est le bilan ?'), /Feu éteint/);
  assert.match(T.answer(f, 'Essai radio, me recevez-vous ?'), /cinq sur cinq/i);
  assert.equal(T.answer(f, 'Bien reçu.'), ''); assert.equal(T.answer(f, 'FPT 1, bien reçu, merci'), '');
  assert.match(T.answer(G.vehicles[0], 'Où êtes-vous ?'), /au centre/);
  assert.match(T.answer(f, 'Faites demi-tour'), /déjà engagés/);
});

test('renfort accordé ou refusé à la voix', () => {
  const { f, call } = world();
  call.renforts.push({ id: 'r1', types: { VSAV: 1 }, from: f.id, at: Date.now(), decision: null });
  T.answer(f, 'FPT 1 de CTA, renfort accordé, un VSAV arrive');
  assert.equal(call.renforts[0].decision, 'accepte'); assert.ok(call.engaged.some((x) => x.startsWith('VSAV')));
  call.renforts.push({ id: 'r2', types: { EPA: 1 }, from: f.id, at: Date.now(), decision: null });
  T.answer(f, 'Négatif, renfort refusé'); assert.equal(call.renforts[1].decision, 'refuse');
});

test('message de l\'opérateur : bon canal, limité, et entendu selon le canal', () => {
  world();
  const m = T.operatorRadio('x'.repeat(900), 99); assert.equal(m.text.length, 300); assert.equal(m.ch, 8);
  assert.ok(C.hears(1, { ch: 5 })); assert.ok(!C.hears(2, { ch: 5 })); assert.ok(C.hears(2, { ch: 5, kind: 'renfort' }));
});

test('les équipes discutent sur le canal commun', async () => {
  world(); assert.equal(T.runChatter(), true);
  await new Promise((r) => setTimeout(r, 30));
  const m = G.radio.find((x) => x.kind === 'causerie'); assert.ok(m && m.ch === 1 && m.ack && m.chat);
});

test('QR code : bonne taille, trois repères', () => {
  const g = qrMatrix('https://joshuacanu368-blip.github.io/urgence18/app/radio/#123456789');
  assert.equal(g.length, 33);
  for (const [r, c] of [[0, 0], [0, 26], [26, 0]]) { assert.ok(g[r][c]); assert.ok(!g[r + 1][c + 1]); assert.ok(g[r + 3][c + 3]); }
});

test('code et voix envoyée au téléphone', () => {
  for (let i = 0; i < 50; i++) assert.ok(L.validCode(L.newCode()));
  assert.ok(!L.validCode('12345')); assert.equal(L.prettyCode('123456789'), '123 456 789');
  const x = Float32Array.from({ length: 2205 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / 22050));
  const y = L.mixTo8k([{ audio: x, sampleRate: 22050, gap: 0 }]);
  assert.ok(Math.abs(y.length - 800) < 10);
  const z = L.muDecode(L.fromB64(L.toB64(L.muEncode(y))));
  assert.ok(y.every((v, i) => Math.abs(v - z[i]) < 0.03));
});

test('le cache hors ligne de la V3 contient tous les fichiers du jeu', () => {
  const sw = fs.readFileSync(new URL('../v3/sw.js', import.meta.url), 'utf8');
  for (const f of fs.readdirSync(new URL('../v3/js/', import.meta.url)).filter((x) => x.endsWith('.js'))) assert.ok(sw.includes(`'js/${f}'`), f);
});

test('alternat : la phrase dite pendant l\'appui est envoyée quand on relâche', async () => {
  class FakeSR {
    start() { FakeSR.last = this; } abort() { this.aborted = true; }
    hear(...t) { this.onresult({ results: t.map((x) => [{ transcript: x }]) }); }
    stop() { setTimeout(() => { this.hear('FPT 1 de CTA', 'votre position'); this.onend(); }, 10); }
  }
  window.SpeechRecognition = FakeSR;
  const { Ptt } = await import('../v3/js/ptt.js');
  const p = new Ptt(), vu = [];
  p.start((t) => vu.push(t)); FakeSR.last.hear('FPT 1 de'); assert.equal(vu.at(-1), 'FPT 1 de');
  assert.equal(await p.stop(), 'FPT 1 de CTA votre position');
  // la reconnaissance s'arrête toute seule pendant l'appui : elle repart et on garde le début
  p.start(() => {}); FakeSR.last.hear('bonjour'); FakeSR.last.onend(); await new Promise((r) => setTimeout(r, 90)); FakeSR.last.stop = function () { this.hear('à tous'); this.onend(); };
  assert.equal(await p.stop(), 'bonjour à tous');
});