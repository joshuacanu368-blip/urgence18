// Sauvegarde de chaque modification dans « main courante\Sauvegardes URGENCE 18 », rangée par version (V1, V2, V3).
// Chaque sous-dossier est une copie complète du projet tel qu'il était à ce moment-là.
//   node scripts/sauvegarde.mjs         -> sauvegarde la dernière modification (lancé tout seul après chaque commit)
//   node scripts/sauvegarde.mjs --tout  -> (re)crée les sauvegardes de tout l'historique (celles qui existent sont gardées)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.resolve(root, '..', 'Sauvegardes URGENCE 18');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

const versionOf = (c, file) => { try { return JSON.parse(git('show', `${c}:${file}`)).version || ''; } catch { return ''; } };
const changed = (c) => git('diff-tree', '--root', '--no-commit-id', '--name-only', '-r', c).split('\n').filter(Boolean);

// Quelles versions du jeu cette modification concerne (une modification de la V2 et de la V3 va dans les deux dossiers)
function families(c) {
  const files = changed(c), out = new Set();
  const v2 = versionOf(c, 'public/version.json');
  if (files.some((f) => /^(v3|radio)\//.test(f) || /^tests\/v3/.test(f))) out.add('V3');
  if (files.some((f) => f.startsWith('public/v1/'))) out.add('V1');
  if (files.some((f) => (f.startsWith('public/') && !f.startsWith('public/v1/')) || /^package(-lock)?\.json$/.test(f) || /^(download|android)\//.test(f))) out.add(v2.startsWith('0.') ? 'V1' : 'V2');
  if (!out.size) out.add(versionOf(c, 'v3/version.json') ? 'V3' : v2.startsWith('0.') ? 'V1' : 'V2'); // outils communs : rangés avec la version en cours
  return [...out];
}
const clean = (s) => s.replace(/ : /g, ' - ').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90).replace(/[ .,-]+$/, '');
// Nom du dossier = la modification apportée (sans numéro de version ni code)
const describe = (subject) => { const s = clean(subject.replace(/^URGENCE 18 /i, '').replace(/^V3\s*(\d+\.\d+\.\d+)?\s*:\s*/i, '').replace(/^(version|v)\s*\d+(\.\d+)*\s*:\s*/i, '').replace(/\s*\(v?\d+\.\d+(\.\d+)?\)\s*$/i, '')); return s.charAt(0).toUpperCase() + s.slice(1); };
const infoCommit = (dir) => { try { return fs.readFileSync(path.join(dir, '_INFOS.txt'), 'utf8').match(/Identifiant \(commit\) : (\w+)/)?.[1] || null; } catch { return null; } };

function save(c) { return families(c).map((fam) => saveIn(c, fam)).filter(Boolean); }
function saveIn(c, fam) {
  const short = c.slice(0, 7);
  const dir = path.join(dest, fam);
  fs.mkdirSync(dir, { recursive: true });
  const existing = fs.readdirSync(dir);
  if (existing.some((n) => infoCommit(path.join(dir, n)) === c)) return null; // déjà sauvegardée
  const [date, subject] = git('log', '-1', '--date=format:%Y-%m-%d %Hh%M', '--format=%ad%x09%s', c).split('\t');
  const v = fam === 'V3' ? versionOf(c, 'v3/version.json') : fam === 'V1' ? versionOf(c, 'public/v1/version.json') || versionOf(c, 'public/version.json') : versionOf(c, 'public/version.json');
  const n = String(existing.filter((x) => /^\d+ - /.test(x)).length + 1).padStart(2, '0');
  const name = `${n} - ${describe(subject)}${v ? ' - version ' + v : ''}`;
  const out = path.join(dir, name);
  const tar = path.join(os.tmpdir(), `urgence18-${short}.tar`);
  git('archive', '--format=tar', '-o', tar, c);
  fs.mkdirSync(out, { recursive: true });
  execFileSync('tar', ['-xf', tar, '-C', out]);
  fs.rmSync(tar, { force: true });
  fs.writeFileSync(path.join(out, '_INFOS.txt'), [
    `Sauvegarde ${fam} du jeu URGENCE 18`, '',
    `Date de la modification : ${date}`, `Code de la sauvegarde : ${short}`, `Version : ${v || '—'}`, `Modification : ${subject}`, `Identifiant (commit) : ${c}`, '',
    'Ce dossier est une copie complète du projet à ce moment-là.',
    'Pour revenir à cet état, demandez à Claude : « remets la version de la sauvegarde ' + short + ' ».', '',
  ].join('\r\n'));
  return path.join(fam, name);
}

fs.mkdirSync(dest, { recursive: true });
// les dossiers déjà faits prennent le nom de leur modification
for (const fam of ['V1', 'V2', 'V3']) {
  const dir = path.join(dest, fam); if (!fs.existsSync(dir)) continue;
  for (const n of fs.readdirSync(dir)) {
    const c = infoCommit(path.join(dir, n)), num = n.match(/^(\d+) - /)?.[1]; if (!c || !num) continue;
    const v = fs.readFileSync(path.join(dir, n, '_INFOS.txt'), 'utf8').match(/Version : ([\d.]+)/)?.[1];
    const want = `${num} - ${describe(git('log', '-1', '--format=%s', c))}${v ? ' - version ' + v : ''}`;
    if (want !== n) { fs.renameSync(path.join(dir, n), path.join(dir, want)); const f = path.join(dir, want, '_INFOS.txt'), t = fs.readFileSync(f, 'utf8'); if (!t.includes('Code de la sauvegarde')) fs.writeFileSync(f, t.replace(/(Date de la modification : [^\r\n]*)/, `\r\nCode de la sauvegarde : ${c.slice(0, 7)}`)); }
  }
}
fs.writeFileSync(path.join(dest, 'LISEZ-MOI.txt'), [
  'Sauvegardes du jeu URGENCE 18', '',
  'V1 : la toute première version (0.3 à 0.9), aujourd\'hui à l\'adresse principale du site.',
  'V2 : la version 2 (2.0 à 2.16), à l\'adresse /v2/.',
  'V3 : la version « Ma ville » (3.0 et suivantes), à l\'adresse /v3/, avec la radio du téléphone.', '',
  'Chaque sous-dossier = une modification, dans l\'ordre (01, 02, 03…), nommé d\'après ce qui a été ajouté ou changé, suivi de son numéro de version. Sa date, son numéro de version et son code sont dans le fichier _INFOS.txt.',
  'C\'est une copie complète du projet à ce moment-là. Une nouvelle sauvegarde est ajoutée automatiquement après chaque modification.',
  'Ne modifiez pas ces dossiers : ce sont des archives. En cas de problème, demandez à Claude de remettre une sauvegarde.', '',
].join('\r\n'));

const only = process.argv.slice(2).filter((x) => /^[0-9a-f]{7,40}$/i.test(x)).map((x) => git('rev-parse', x)); // node scripts/sauvegarde.mjs <code> : ranger une modification précise
const commits = only.length ? only : process.argv.includes('--tout') ? git('rev-list', '--reverse', 'HEAD').split('\n') : [git('rev-parse', 'HEAD')];
let made = 0;
for (const c of commits) for (const r of save(c)) { made++; console.log('Sauvegardé :', r); }
// numéros dans l'ordre chronologique des modifications, dans chaque dossier de version
for (const fam of ['V1', 'V2', 'V3']) {
  const dir = path.join(dest, fam); if (!fs.existsSync(dir)) continue;
  const items = fs.readdirSync(dir).map((n) => ({ n, c: infoCommit(path.join(dir, n)) })).filter((x) => x.c)
    .map((x) => ({ ...x, t: +git('log', '-1', '--format=%ct', x.c) })).sort((a, b) => a.t - b.t);
  const moves = items.map((x, i) => ({ ...x, want: `${String(i + 1).padStart(2, '0')} - ${x.n.replace(/^\d+ - /, '')}` })).filter((x) => x.want !== x.n);
  for (const x of moves) fs.renameSync(path.join(dir, x.n), path.join(dir, `~${x.c}`));
  for (const x of moves) fs.renameSync(path.join(dir, `~${x.c}`), path.join(dir, x.want));
}console.log(made ? `${made} sauvegarde(s) ajoutée(s) dans ${dest}` : 'Rien de nouveau à sauvegarder.');
