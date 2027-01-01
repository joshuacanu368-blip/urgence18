// V3 : les trois liaisons de la radio du téléphone (Internet, Wi-Fi sans Internet, Bluetooth).
import test from 'node:test';
import assert from 'node:assert/strict';

const opened = [];
globalThis.WebSocket = class { constructor(url) { this.url = url; this.readyState = 0; opened.push(url); } send() {} close() {} };
const L = await import('../v3/js/radiolink.js');

test('adresse du QR code : code seul, Wi-Fi ou Bluetooth', () => {
  assert.deepEqual(L.parseAddr('123456789'), { code: '123456789', via: null });
  assert.deepEqual(L.parseAddr('#123456789~w192.168.1.20'), { code: '123456789', via: { w: '192.168.1.20' } });
  assert.deepEqual(L.parseAddr('123 456 789~b'), { code: '123456789', via: 'b' });
  assert.equal(L.parseAddr('023456789'), null); // un code ne commence jamais par 0
  assert.equal(L.parseAddr('123456789~x'), null);
  for (const via of [null, 'b', { w: '10.0.0.7' }]) assert.deepEqual(L.parseAddr('555666777' + L.viaTag(via)).via, via);
});

test('la bonne liaison selon le mode', () => {
  opened.length = 0;
  const net = L.makeLink({ role: 'pc', code: '123456789' });
  assert.ok(net instanceof L.RadioLink); assert.match(opened[0], /^wss:\/\/.*supabase\.co\/realtime/);
  const pc = L.makeLink({ role: 'pc', code: '123456789', via: { w: '192.168.1.20' } });
  assert.match(opened[1], /^ws:\/\/127\.0\.0\.1:47180\/realtime/); // l'ordinateur parle au programme local
  const tel = L.makeLink({ role: 'tel', code: '123456789', via: { w: '192.168.1.20' } });
  assert.match(opened[2], /^ws:\/\/192\.168\.1\.20:47180\/realtime/); // le téléphone va chez l'ordinateur
  assert.ok(L.makeLink({ role: 'pc', code: '123456789', via: 'b' }) instanceof L.BtPcHub);
  const bt = L.makeLink({ role: 'tel', code: '123456789', via: 'b' });
  assert.ok(bt instanceof L.BtPhoneLink); assert.equal(bt.send('ping'), false); // sans l'appli : pas de Bluetooth
  for (const l of [net, pc, tel, bt]) l.close();
});

test('Bluetooth : le téléphone (appli) reçoit et envoie par le pont Android', () => {
  const sent = []; let started = null;
  globalThis.U18Android = { btStart: (c) => { started = c; }, btSend: (j) => sent.push(JSON.parse(j)), btStop() {} };
  const got = [], errs = []; let up = null;
  const link = L.makeLink({ role: 'tel', code: '123456789', via: 'b', onMessage: (p) => got.push(p), onState: (u) => { up = u; }, onError: (e) => errs.push(e) });
  assert.equal(started, '123456789');
  globalThis.__u18bt('state', '1'); assert.equal(up, true);
  globalThis.__u18bt('msg', JSON.stringify({ ty: 'msg', text: 'Feu éteint', f: 'pc' }));
  globalThis.__u18bt('msg', JSON.stringify({ ty: 'hello', f: 'tel' })); // ses propres messages sont ignorés
  assert.deepEqual(got.map((p) => p.text), ['Feu éteint']);
  assert.ok(link.send('tx', { text: 'Bien reçu.' }));
  assert.equal(sent[0].ty, 'tx'); assert.equal(sent[0].f, 'tel');
  globalThis.__u18bt('err', 'Bluetooth éteint'); assert.deepEqual(errs, ['Bluetooth éteint']);
  link.close(); delete globalThis.U18Android;
});

test('Bluetooth : découpage en petits morceaux et recollage (accents, longs messages)', () => {
  const text = JSON.stringify({ ty: 'log', list: Array.from({ length: 40 }, (_, i) => ({ text: `Message n°${i} : départ VSAV, « évacuation » 🚒` })) });
  const chunks = L.btChunks(text, 180);
  assert.ok(chunks.length > 10);
  assert.ok(chunks.every((c) => c.length <= 181));
  assert.ok(chunks.slice(0, -1).every((c) => c[0] === 1) && chunks.at(-1)[0] === 0);
  const out = []; const j = new L.BtJoin((t) => out.push(t));
  for (const c of chunks) j.push(c);
  assert.deepEqual(out, [text]);
  j.push(L.btChunks('{}')[0]); assert.equal(out[1], '{}');
});
