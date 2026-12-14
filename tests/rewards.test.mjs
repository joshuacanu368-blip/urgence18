import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, byId } from '../public/js/data/scenarios.js';
import { currentSeason } from '../public/js/data/scenarios-extra.js';
import { QUESTIONS } from '../public/js/data/exams.js';
import { FACT_LABELS as Q } from '../public/js/dialogue.js';
import { mergeProfiles } from '../public/js/cloud.js';

test('appels insolites et missions spéciales bien formés', () => {
  const rares = SCENARIOS.filter((s) => s.rare), specials = SCENARIOS.filter((s) => s.special && !s.hidden);
  assert.ok(rares.length >= 8); assert.ok(specials.length >= 3);
  for (const s of rares) assert.ok(s.emoji, s.id);
  for (const s of SCENARIOS.filter((x) => x.wave)) for (const w of s.wave) assert.ok(byId[w.tpl], `${s.id} → ${w.tpl}`);
  for (const s of SCENARIOS) for (const k of s.key || []) assert.ok(Q[k] || ['callback', 'gps', 'where'].includes(k), `${s.id}: clé ${k}`);
});
test('saisons', () => {
  assert.equal(currentSeason(new Date(2026, 0, 10)), 'hiver');
  assert.equal(currentSeason(new Date(2026, 3, 10)), 'printemps');
  assert.equal(currentSeason(new Date(2026, 6, 10)), 'ete');
  assert.equal(currentSeason(new Date(2026, 9, 10)), 'automne');
  assert.equal(currentSeason(new Date(2026, 11, 25)), 'hiver');
  assert.ok(SCENARIOS.some((s) => s.saisons?.includes('ete')));
});
test('questions d\'examen valides', () => {
  for (const n of [1, 2, 3]) assert.ok(QUESTIONS.filter((q) => q.n === n).length >= 8);
  for (const q of QUESTIONS) assert.ok(q.ok >= 0 && q.ok < q.r.length, q.q);
});
test('fusion cloud : carnet, médailles et grade ne se perdent pas', () => {
  const a = { stats: { missions: 10 }, rare: { x: 1 }, medals: { m: 1 }, rank: 2 };
  const b = { stats: { missions: 5 }, rare: { y: 2 }, medals: { n: 3 }, rank: 3 };
  const m = mergeProfiles(a, b);
  assert.deepEqual(Object.keys(m.rare).sort(), ['x', 'y']);
  assert.deepEqual(Object.keys(m.medals).sort(), ['m', 'n']);
  assert.equal(m.rank, 3);
});