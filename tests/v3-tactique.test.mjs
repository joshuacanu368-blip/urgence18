// V3 : trafic tactique sur les canaux d'intervention (suspect en fuite, interpellé, bouton d'alerte, feu maîtrisé…).
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {};
globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, baseURI: 'https://exemple.fr/v3/' };

const { G } = await import('../v3/js/game.js');
const fleet = await import('../v3/js/fleet.js');
const T = await import('../v3/js/tactical.js');
const C = await import('../v3/js/channels.js');
const { byId } = await import('../v3/js/data/scenarios.js');
const { sim } = await import('../v3/js/util.js');
const { audioState } = await import('../v3/js/audio.js'); audioState.muted = true;

// générateur pseudo-aléatoire reproductible
const seeded = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const low = () => 0.01; // tout passe, bouton d'alerte compris

function world(tplId, types = ['PS 1 ARL', 'BAC 1 ARL']) {
  G.poste = '112'; G.paused = false;
  G.stations = [{ id: 'a', nom: 'Commissariat A', commune: 'Arles', service: 'police', lat: 43.67, lon: 4.63, vehicleIds: [], history: [] }];
  const v = (id, status) => ({ id, type: id.split(' ')[0], station: 'a', status, pos: [43.67, 4.63], crew: ['Brig. Roux'], history: [] });
  G.vehicles = [...types.map((id) => v(id, 'intervention')), v('PS 2 ARL', 'dispo'), v('FPT 1 ARL', 'dispo')];
  G.stations[0].vehicleIds = G.vehicles.map((x) => x.id);
  G.radio = []; G.calls = [];
  const call = { id: `c-${tplId}`, num: '2027-000042', caller: { phone: '0600000000' }, ticket: { motif: 'Attaque' }, tpl: byId[tplId], v: {},
    loc: { lat: 43.67, lon: 4.63, commune: 'Arles' }, location: { numero: '12', voie: 'Rue de la République', commune: 'Arles', lat: 43.67, lon: 4.63 },
    locDetails: { direction: 'Tarascon' }, renforts: [], engaged: [...types], engageLog: [], flags: {}, radioIds: [], transcript: [], informed: new Set(), revealed: new Set(), autoEngaged: [],
    phase: 'sur les lieux', sceneTimers: [] };
  for (const id of types) fleet.vehicle(id).callId = call.id;
  G.calls.push(call);
  return call;
}

test('type de script selon la mission', () => {
  assert.equal(T.scriptKind(byId['attaque-salle']), 'attentat');
  assert.equal(T.scriptKind(byId['prise-otage']), 'otage');
  assert.equal(T.scriptKind(byId['rixe']), 'rixe');
  assert.equal(T.scriptKind(byId['cambriolage-en-cours']), 'cambriolage');
  assert.equal(T.scriptKind(byId['feu-appartement']), 'feu');
  assert.equal(T.scriptKind(byId['feu-vegetation']), 'vegetation');
  assert.equal(T.scriptKind(byId['avp-vl-arbre']), 'avp');
  assert.equal(T.scriptKind(byId['malaise-thoracique']), 'secours');
  assert.equal(T.scriptKind({ motif: 'Individu menaçant / armé' }), 'arme'); // repli sur le motif
  assert.equal(T.scriptKind({ domaine: 'Police / gendarmerie', motif: 'Autre chose' }), 'police');
  assert.equal(T.serviceOfKind('attentat'), 'police');
  assert.equal(T.serviceOfKind('feu'), 'pompiers');
});

test('script : vraie adresse, 4 à 10 messages, reproductible avec une graine', () => {
  const call = world('attaque-rue');
  const a = T.buildScript(call, seeded(7)), b = T.buildScript(call, seeded(7));
  assert.deepEqual(a.steps, b.steps);
  assert.ok(a.steps.length >= 4 && a.steps.length <= 10, `${a.steps.length} messages`);
  const all = a.steps.map((s) => s.text || '').join(' ');
  assert.match(all, /12 Rue de la République|la Rue de la République/);
  assert.doesNotMatch(all, /\{(aulieu|voie|lavoie|delavoie|commune|vers|signal)\}/); // tout est rempli (sauf {u2}, rempli à l'envoi)
  for (const id of Object.keys(byId)) {
    const s = T.buildScript({ ...call, tpl: byId[id] }, seeded(id.length));
    assert.ok(s.steps.length >= 4 && s.steps.length <= 10, `${id} : ${s.steps.length}`);
  }
});

test('bouton d\'alerte : possible sur une mission violente, jamais sur un feu de poubelle', () => {
  const call = world('attaque-rue');
  const s = T.buildScript(call, low);
  const i = s.steps.findIndex((x) => x.panic);
  assert.ok(i > 0, 'bouton d\'alerte présent');
  assert.match(s.steps[i].text, /Bouton d'alerte|Urgent/);
  assert.ok(s.steps.findIndex((x) => x.follow) > i, 'la suite vient après');
  assert.ok(!T.buildScript(call, () => 0.99).steps.some((x) => x.panic)); // tirage haut : pas d'alerte
  assert.ok(!T.buildScript({ ...call, tpl: byId['feu-poubelle'] }, low).steps.some((x) => x.panic));
});

test('planning : dans l\'ordre, au moins 20 s entre deux messages, tient dans la durée', () => {
  const times = T.planTimes(8, 0, 300000, seeded(3));
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= T.MIN_GAP, `écart ${times[i] - times[i - 1]}`);
  assert.ok(times.at(-1) <= 300000);
  const steps = T.buildScript(world('attaque-rue'), low).steps;
  const short = T.fitSteps(steps, 60000); // une minute : 4 messages au plus
  assert.ok(short.length <= 4);
  assert.ok(short.some((x) => x.panic), 'le bouton d\'alerte est gardé');
  assert.equal(short[0].text, steps[0].text);
});

test('en jeu : messages sur le canal de l\'intervention, bouton d\'alerte = vraie demande de renfort', () => {
  const realNow = Date.now; let now = 1_000_000; Date.now = () => now;
  try {
    const call = world('attaque-rue');
    call.sceneEndAt = now + (2400 * 1000) / sim.speed;
    const plan = T.startTactical(call, low);
    assert.ok(plan && call.tactical);
    assert.equal(T.startTactical(call, low), null); // une seule fois par affaire
    const ch = C.channelOfVehicle(fleet.vehicle('BAC 1 ARL'));
    assert.ok(ch >= 5 && ch <= 8);
    // on avance le temps : les messages arrivent un par un
    let panicSeen = false;
    for (let k = 0; k < 400 && !panicSeen; k++) {
      now += 1000; fleet.tick(0);
      panicSeen = G.radio.some((m) => m.panic);
    }
    const tac = G.radio.filter((m) => m.kind === 'tactique');
    assert.ok(tac.length >= 1, 'au moins un message tactique avant l\'alerte');
    assert.ok(tac.every((m) => m.ch === ch && m.ack && m.quiet), 'sur le canal 5-8, sans bip ni acquittement');
    assert.equal(tac[0].from, 'BAC 1 ARL'); // le chef sur place parle : BAC avant PS
    for (let i = 1; i < tac.length; i++) assert.ok(tac[i].t - tac[i - 1].t >= T.MIN_GAP);
    const alert = G.radio.find((m) => m.panic);
    assert.equal(alert.kind, 'renfort');
    const r = call.renforts.find((x) => x.id === alert.renfortId);
    assert.ok(r && r.justified && r.reason === 'alerte');
    const sent = fleet.answerRenfort(call, r.id, true);
    assert.deepEqual(sent, ['PS 2 ARL']);
    now += 5000; fleet.tick(0);
    assert.ok(G.radio.some((m) => m.kind === 'tactique' && /Bien reçu le renfort/.test(m.text)), 'l\'équipe accuse réception du renfort');
    // fin d'intervention : plus rien
    call.sceneDoneAt = now; call.phase = 'terminée';
    const n = G.radio.length;
    for (let k = 0; k < 600; k++) { now += 1000; fleet.tick(0); }
    assert.equal(G.radio.filter((m) => m.kind === 'tactique').length, G.radio.slice(0, n).filter((m) => m.kind === 'tactique').length);
  } finally { Date.now = realNow; for (const v of G.vehicles) { v.timer = null; v.move = null; } }
});

test('pas de message si aucune équipe du bon service n\'est sur place', () => {
  const realNow = Date.now; let now = 5_000_000; Date.now = () => now;
  try {
    const call = world('attaque-rue', ['FPT 9 ARL']); // seulement des pompiers : ils ne racontent pas l'interpellation
    call.sceneEndAt = now + 400000;
    T.startTactical(call, seeded(1));
    for (let k = 0; k < 500; k++) { now += 1000; fleet.tick(0); }
    assert.equal(G.radio.filter((m) => m.kind === 'tactique' || m.panic).length, 0);
  } finally { Date.now = realNow; }
});
