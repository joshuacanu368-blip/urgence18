// Sauvegardes locales SQLite (module intégré à Node.js, aucune installation).
'use strict';
const path = require('node:path');
const fs = require('node:fs');
process.removeAllListeners('warning'); // masque l'avertissement "experimental" de node:sqlite
const { DatabaseSync } = require('node:sqlite');

const dir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'urgence18.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT);
  CREATE TABLE IF NOT EXISTS missions (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, mode TEXT, scenario TEXT, titre TEXT, note REAL, xp INTEGER, json TEXT);
  CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, v TEXT, t INTEGER);
`);

module.exports = {
  loadProfile() {
    const r = db.prepare('SELECT json FROM profile WHERE id = 1').get();
    return r ? JSON.parse(r.json) : null;
  },
  saveProfile(p) {
    db.prepare('INSERT INTO profile (id, json, updated) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated = excluded.updated')
      .run(JSON.stringify(p), new Date().toISOString());
  },
  addMission(m) {
    const r = db.prepare('INSERT INTO missions (date, mode, scenario, titre, note, xp, json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), m.mode || '', m.scenario || '', m.titre || '', +m.note || 0, +m.xp || 0, JSON.stringify(m));
    return Number(r.lastInsertRowid);
  },
  listMissions(limit = 100) {
    return db.prepare('SELECT id, date, json FROM missions ORDER BY id DESC LIMIT ?').all(limit)
      .map((r) => ({ id: r.id, date: r.date, ...JSON.parse(r.json) }));
  },
  resetAll() { db.exec('DELETE FROM profile; DELETE FROM missions;'); },
  cacheGet(k) {
    const r = db.prepare('SELECT v FROM cache WHERE k = ?').get(k);
    return r ? JSON.parse(r.v) : null;
  },
  cacheSet(k, v) {
    db.prepare('INSERT OR REPLACE INTO cache (k, v, t) VALUES (?, ?, ?)').run(k, JSON.stringify(v), Date.now());
  },
};
