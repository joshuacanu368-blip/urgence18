// V3 : gestes guidés (l'appelant le fait, ou demande comment faire) et appels en doublon rattachés à la même affaire.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {};
globalThis.document ??= { getElementById: () => null, querySelector: () => null, addEventListener() {}, baseURI: 'https://exemple.fr/v3/' };

const { answer, gestureProgress } = await import('../v3/js/dialogue.js');
const { G, linkCall, canLink, linkTargets, colleagueTakes, colleagueFiches, canAddColleague, addColleagueFiche } = await import('../v3/js/game.js');
const { bus } = await import('../v3/js/util.js');
const { evaluate } = await import('../v3/js/scoring.js');
const { SCENARIOS, byId } = await import('../v3/js/data/scenarios.js');
const { audioState } = await import('../v3/js/audio.js'); audioState.muted = true;

const call = (howto, flags = {}) => ({
  tpl: { facts: {} }, v: { il: 'il', Il: 'Il', le: 'le', e: '' }, caller: { profile: 'calme', prenom: 'Luc', nom: 'Roux', phone: '06' }, howtoChance: howto,
  transcript: [], loc: {}, locMode: 'exact', locDetails: {}, flags,
  counters: { interruptions: 0, greet: 0, reassure: 0, repeats: 0, panicBlocks: 0, misunderstood: 0 },
  advice: new Set(), adviceTimes: {}, activeEvents: [{ need: ['cpr'], handled: false }], asked: {}, revealed: new Set(), lastAnswer: {}, lastVariant: {}, stress: 30, turns: 0,
});

test('geste : l\'appelant le fait et le dit', () => {
  const c = call(0, { arret: true });
  const r = answer(c, 'Commencez le massage cardiaque.');
  assert.deepEqual(r.gestures, ['cpr']);
  assert.match(r.text, /appuie|masse/i);
  assert.ok(c.flags.cprStarted && c.activeEvents[0].handled);
  assert.match(gestureProgress(c, 'cpr', 0), /continue/i); // plus tard : « je continue ? »
});

test('geste : il ne sait pas faire, demande comment, puis le fait une fois guidé', () => {
  const c = call(1, { arret: true });
  const r = answer(c, 'Commencez le massage cardiaque.');
  assert.match(r.text, /comment|sais pas/i);
  assert.equal(c.gestures.cpr.state, 'asking');
  assert.ok(!c.flags.cprStarted && !c.activeEvents[0].handled); // pas encore fait
  assert.match(answer(c, 'Faites le massage !').text, /comment|explique/i); // redire l'ordre ne suffit pas
  const g = answer(c, 'Mettez vos mains l\'une sur l\'autre au milieu de la poitrine, bras tendus, et appuyez fort en comptant.');
  assert.deepEqual(g.gestures, ['cpr']);
  assert.match(g.text, /appuie|compte/i);
  assert.ok(c.flags.cprStarted && c.activeEvents[0].handled);
  assert.equal(c.counters.guided, 1);
});

test('geste expliqué dès la première phrase : il le fait tout de suite', () => {
  const c = call(1);
  const r = answer(c, 'Mettez-le en PLS : son bras à angle droit, pliez sa jambe et tournez-le vers vous sur le côté.');
  assert.equal(c.gestures.pls.state, 'doing');
  assert.deepEqual(r.gestures, ['pls']);
});

test('appels en doublon : témoins de la prise d\'otages, même endroit', () => {
  assert.ok(byId['prise-otage'].doublons.length >= 2);
  for (const d of byId['prise-otage'].doublons) { const t = byId[d.tpl]; assert.ok(t && t.hidden && t.doublon === 'prise-otage', d.tpl); }
  assert.ok(SCENARIOS.filter((s) => s.doublon).every((s) => s.intro?.length && s.key?.length && s.moyens?.required));
});

const mk = (id, o = {}) => ({ id, num: `2027-00${id}`, status: 'active', pickupAt: 1000, firstRingAt: 0, endAt: 30000, closedAt: null, engaged: [], transcript: [], ticket: { infos: '', nom: '' },
  tpl: { id: 'prise-otage-passant', titre: 'T', difficulte: 2, key: ['what', 'where'], advice: { expected: ['secure'] } }, caller: { phone: '06 11', profileLabel: 'calme' }, loc: { label: 'X' },
  counters: { repeats: 0, silences: 0, reassure: 1, missed: 0 }, advice: new Set(['secure', 'help_coming']), revealed: new Set(['what']), ...o });

test('rattacher : une seule fiche, bien noté si c\'est le même événement', () => {
  const main = mk('1', { tpl: { ...mk('x').tpl, id: 'prise-otage' } }), dup = mk('2', { dupOf: '1' }), other = mk('3');
  G.calls = [main, dup, other];
  assert.ok(canLink(dup));
  assert.deepEqual(linkTargets(dup).map((c) => c.id), ['1', '3']);
  assert.ok(linkCall('2', '1'));
  assert.equal(dup.ticket, main.ticket); // même fiche
  assert.deepEqual(main.linked, ['2']);
  dup.closedAt = 31000;
  const r = evaluate(dup);
  assert.equal(r.crit.length, 10);
  assert.ok(r.note >= 16, `note ${r.note}`);
  assert.ok(r.good.some((x) => /rattaché/.test(x)));
  // rattacher un appel qui n'a rien à voir : pénalisé
  const wrong = mk('4'); G.calls.push(wrong); linkCall('4', '1'); wrong.closedAt = 31000;
  const w = evaluate(wrong);
  assert.ok(w.note < 10, `note ${w.note}`);
  assert.ok(w.errors.some((x) => /nouvelle affaire/.test(x)));
  G.calls = [];
});

test('déjà en ligne : un collègue prend l\'appel en doublon, prévient, et on ajoute sa fiche', async () => {
  G.mode = 'libre'; G.colleagueDelayMs = 50;
  const full = { activeEvents: [], autoEngaged: [], flags: {}, renforts: [], engageLog: [], informed: new Set(), events: [], locMode: 'normal', locDetails: {}, poste: '112', asked: {}, adviceTimes: {}, radioIds: [], radioAcked: [] };
  const main = mk('10', { ...full, tpl: { ...mk('x').tpl, id: 'prise-otage', moyens: { required: {} } }, v: { etab: 'la supérette' } }), other = mk('11', { ...full, tpl: { ...mk('x').tpl, id: 'vol-arrache', moyens: { required: {} } } });
  G.calls = [main, other]; G.colleagueFiches = [];
  const notes = []; const off = bus.on('notify', (n) => notes.push(n.text));
  const f = colleagueTakes(main, 'prise-otage-passant');
  assert.ok(f && f.infos.length >= 2 && /supérette/.test(f.infos[0]), JSON.stringify(f?.infos));
  assert.equal(f.mainId, '10');
  assert.ok(!canAddColleague(main)); // pas encore prévenu
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(f.told && notes.some((t) => /autre opérateur/.test(t) && /Fiche \d{3}/.test(t)), notes.join(' | '));
  assert.ok(canAddColleague(main));
  assert.ok(addColleagueFiche('10', f.id));
  assert.ok(f.right && /pris par/.test(main.ticket.infos));
  main.closedAt = 31000; assert.ok(evaluate(main).good.some((x) => /collègue/.test(x)));
  // fiche oubliée : pénalité ; ajoutée à la mauvaise affaire : pénalité
  const g2 = colleagueTakes(main, 'prise-otage-voisin'); await new Promise((r) => setTimeout(r, 120));
  assert.ok(evaluate(main).errors.some((x) => /ajouter sa fiche/.test(x)));
  assert.ok(addColleagueFiche('11', g2.id)); other.closedAt = 31000;
  assert.ok(evaluate(other).errors.some((x) => /mauvaise affaire/.test(x)));
  assert.equal(colleagueFiches().length, 2);
  G.calls = []; G.colleagueFiches = []; G.mode = null; delete G.colleagueDelayMs; off();
});
