// Calendrier de présence : un cadeau par jour, jamais deux le même jour, rien de perdu si on manque un jour,
// et les grands paliers (7, 14, 21, 30, 60, 100, 365).
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimDay, dayGifts, pendingDay, claimedToday, nextBig, boostMult, useBoost, TITLES } from '../public/js/calendar.js';

const at = (y, m, d) => new Date(y, m - 1, d, 12);
const fresh = () => ({ money: 1000, items: { joker: 0, cafe: 0, spin: 0, express: 0 }, parcels: 0 });

test('un seul cadeau par jour', () => {
  const p = fresh();
  assert.equal(pendingDay(p, '2026-12-15'), 1);
  assert.ok(claimDay(p, at(2026, 12, 15)).length >= 1);
  assert.equal(p.money, 1200); // jour 1 : 200 €
  assert.deepEqual(claimDay(p, at(2026, 12, 15)), []); // 2e appel du même jour : rien
  assert.equal(p.money, 1200);
  assert.equal(claimedToday(p, '2026-12-15'), true);
  claimDay(p, at(2026, 12, 16));
  assert.equal(p.items.joker, 1); // jour 2 : joker
});

test('un jour manqué ne remet rien à zéro', () => {
  const p = fresh();
  claimDay(p, at(2026, 12, 1)); claimDay(p, at(2026, 12, 2));
  claimDay(p, at(2026, 12, 20)); // 18 jours plus tard
  assert.equal(p.cal.n, 3);
  assert.equal(p.items.cafe, 1); // jour 3 : pause café
});

test('semaine type puis grands paliers', () => {
  const p = fresh(); const start = at(2026, 1, 1);
  const claim = (k) => claimDay(p, new Date(start.getTime() + k * 864e5));
  for (let k = 0; k < 6; k++) claim(k);
  assert.equal(p.items.spin, 1); assert.equal(p.items.express, 1); assert.equal(p.xpBoost, 3);
  claim(6); // jour 7
  assert.equal(p.parcels, 1); assert.ok(p.insignes.semaine);
  for (let k = 7; k < 14; k++) claim(k); // jour 14
  assert.equal(p.forceRare, true);
  for (let k = 14; k < 21; k++) claim(k); // jour 21
  assert.equal(p.vouchers.engin, 1);
  for (let k = 21; k < 30; k++) claim(k); // jour 30
  assert.equal(p.title, 'fidele'); assert.ok(Object.keys(p.insignes).some((x) => x.startsWith('mois:')));
  for (let k = 30; k < 100; k++) claim(k); // jour 100
  assert.equal(p.vouchers.HELI, 1); assert.equal(p.title, 'legende'); assert.ok(p.titles.pilier);
  for (let k = 100; k < 365; k++) claim(k);
  assert.ok(p.titles.gardien); assert.equal(p.cal.n, 365);
  for (const k of Object.keys(p.titles)) assert.ok(TITLES[k]);
});

test('le budget suit : 200 € le jour 1, 500 € en plus au jour 14, 1 500 € tous les 30 jours', () => {
  assert.equal(dayGifts(1)[0].give.money, 200);
  assert.equal(dayGifts(14).find((g) => g.give.money === 500) != null, true);
  assert.equal(dayGifts(90).some((g) => g.give.money === 1500), true);
  assert.equal(nextBig(15).day, 21); assert.equal(nextBig(100).day, 120);
});

test('double XP du calendrier : 3 appels puis fini', () => {
  const p = { xpBoost: 3 };
  for (let k = 0; k < 3; k++) { assert.equal(boostMult(p), 2); useBoost(p); }
  assert.equal(boostMult(p), 1); useBoost(p); assert.equal(p.xpBoost, 0);
});
