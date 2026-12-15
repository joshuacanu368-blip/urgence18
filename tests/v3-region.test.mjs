// V3 « Ma ville » : construction du secteur à partir des données OpenStreetMap / BAN (sans réseau).
import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, assemble, parseCsv, shortId, buildGazetteer, samplePoints, nominatimToElements, km } from '../v3/js/region.js';

const city = { nom: 'Villeneuve', code: '99999', dep: '99', cp: '99000', pop: 50000, lat: 45.0, lon: 5.0 };
const el = (id, lat, lon, tags) => ({ type: 'node', id, lat, lon, tags });
const OSM = [
  el(1, 45.001, 5.001, { amenity: 'fire_station', name: 'Centre de secours principal de Villeneuve' }),
  { type: 'way', id: 2, center: { lat: 45.0011, lon: 5.0011 }, tags: { amenity: 'fire_station' } }, // même caserne (bâtiment)
  el(3, 45.05, 5.05, { amenity: 'fire_station', name: 'Sapeurs-Pompiers' }),
  el(4, 45.02, 4.98, { amenity: 'fire_station', name: 'Musée des pompiers' }),
  el(5, 45.003, 5.002, { amenity: 'police', name: 'Commissariat de police de Villeneuve', operator: 'Police nationale' }),
  el(6, 45.004, 5.003, { amenity: 'police', name: 'Police municipale' }),
  el(7, 45.08, 5.1, { amenity: 'police', name: 'Gendarmerie nationale', operator: 'Gendarmerie nationale' }),
  el(8, 45.01, 5.01, { amenity: 'hospital', name: 'Centre hospitalier de Villeneuve', emergency: 'yes' }),
  el(9, 45.0102, 5.0103, { aeroway: 'helipad' }),
  el(10, 45.3, 5.2, { amenity: 'hospital', name: 'Clinique des Lilas', emergency: 'yes' }),
  el(11, 45.02, 5.02, { amenity: 'hospital', name: 'EHPAD Les Mimosas' }),
];
const places = new Map([['node/1', { commune: 'Villeneuve' }], ['way/2', { commune: 'Villeneuve' }], ['node/3', { commune: 'Bourg-Neuf' }], ['node/5', { commune: 'Villeneuve' }],
  ['node/7', { commune: 'Saint-Paul' }], ['node/8', { commune: 'Villeneuve' }], ['node/10', { commune: 'Ailleurs' }]]);
const communes = [{ nom: 'Villeneuve', pop: 50000, cps: ['99000'], lat: 45, lon: 5 }, { nom: 'Bourg-Neuf', pop: 3000, cps: ['99100'], lat: 45.05, lon: 5.05 }, { nom: 'Saint-Paul', pop: 1200, cps: ['99200'], lat: 45.08, lon: 5.1 }];

test('tri des points OpenStreetMap : doublons, musées, police municipale et EHPAD écartés', () => {
  const pts = classify(OSM);
  assert.equal(pts.filter((p) => p.kind === 'fire').length, 2);
  assert.equal(pts.filter((p) => p.kind === 'police').length, 1);
  assert.equal(pts.filter((p) => p.kind === 'gend').length, 1);
  assert.equal(pts.filter((p) => p.kind === 'urg').length, 2);
  assert.ok(!pts.some((p) => /EHPAD|Musée|municipale/.test(p.name)));
});

test('secteur : casernes, police, SMUR à l\'hôpital, hélicoptère à l\'hélistation, RAID', () => {
  const r = assemble(city, classify(OSM), places, communes);
  const fire = r.stations.filter((s) => s.service === 'pompiers');
  assert.equal(fire.length, 2);
  assert.equal(fire[0].nom, 'Centre de secours principal de Villeneuve');
  assert.equal(fire[1].nom, 'Centre de secours de Bourg-Neuf'); // nom générique remplacé
  assert.ok(fire[0].vehicles.includes('EPA') && fire[0].vehicles.includes('VSAV'));
  assert.ok(r.stations.some((s) => s.nom === 'Brigade de gendarmerie de Saint-Paul' && s.vehicles.includes('GEND')));
  const smur = r.stations.filter((s) => s.service === 'samu');
  assert.ok(smur.length >= 1);
  assert.ok(smur[0].nom.includes('Centre hospitalier de Villeneuve'), 'le SMUR part de l\'hôpital public');
  assert.ok(r.stations.some((s) => s.vehicles.includes('HELI')), 'un hélicoptère');
  assert.ok(r.stations.some((s) => s.id === 'RAI'));
  assert.equal(new Set(r.stations.map((s) => s.id)).size, r.stations.length, 'identifiants uniques');
  assert.ok(r.hospitals.length >= 1 && r.cps.includes('99100'));
  assert.deepEqual(r.neighbors.Villeneuve, ['Bourg-Neuf', 'Saint-Paul']);
});

test('sans aucune donnée : bases fictives autour de la ville (le jeu reste jouable)', () => {
  const r = assemble(city, [], new Map(), []);
  for (const svc of ['pompiers', 'police', 'samu']) assert.ok(r.stations.some((s) => s.service === svc), svc);
  assert.ok(r.hospitals.length === 1);
});

test('lecture CSV (guillemets, virgules) et identifiants courts', () => {
  const rows = parseCsv('a,b,c\n1,"x, y",3\n"4 ""bis""",5,\n');
  assert.deepEqual(rows, [{ a: '1', b: 'x, y', c: '3' }, { a: '4 "bis"', b: '5', c: '' }]);
  const used = new Set();
  const ids = ['Lyon', 'Lyon', 'Lyon', 'Saint-Étienne', 'Le Puy-en-Velay'].map((n) => shortId(n, used));
  assert.equal(new Set(ids).size, 5); assert.ok(ids.every((i) => /^[A-Z0-9]{3}$/.test(i)));
});

test('répertoire d\'adresses : seulement des coordonnées exactes, campagne repérée', () => {
  const pts = [{ lat: 45, lon: 5, town: true }, { lat: 45.1, lon: 5.1, town: false }, { lat: 45.2, lon: 5.2, town: true }];
  const row = (label, lat, lon, dist, type = 'housenumber', street = 'Rue Haute') => ({ result_label: label, result_latitude: lat, result_longitude: lon, result_distance: dist, result_type: type, result_housenumber: '3', result_street: street, result_postcode: '99000', result_city: 'Villeneuve', result_citycode: '99999' });
  const g = buildGazetteer(pts, [row('3 Rue Haute 99000 Villeneuve', 45, 5, 10), row('Chemin du Bois 99000 Villeneuve', 45.1, 5.1, 400, 'street', 'Chemin du Bois'), { result_label: 'sans coordonnées', result_latitude: '' }], communes, {});
  assert.equal(g.length, 2);
  const rural = g.find((a) => a.rural);
  assert.ok(rural && rural.type === 'street' && rural.provenance !== rural.direction);
  const s = samplePoints(city, communes, 10, 5);
  assert.equal(s.length, 15);
  assert.ok(s.every((p) => km(city, p) < 30));
});

test('Nominatim (secours) converti au même format qu\'Overpass', () => {
  const els = nominatimToElements([{ osm_type: 'node', osm_id: 1, lat: '45.1', lon: '5.1', category: 'amenity', type: 'fire_station', name: 'CIS Test' },
    { osm_type: 'node', osm_id: 2, lat: '45.2', lon: '5.2', category: 'aeroway', type: 'helipad', name: '' },
    { osm_type: 'node', osm_id: 3, lat: '45.2', lon: '5.2', category: 'amenity', type: 'restaurant', name: 'Chez Paul' }]);
  assert.equal(els.length, 2);
  assert.equal(classify(els).filter((p) => p.kind === 'fire').length, 1);
});
