// Prépare le site publié sur GitHub Pages dans le dossier _site :
// - la version 1 (copie figée dans public/v1) à l'adresse principale, comme avant ;
// - la version 2 (le reste de public/) dans le sous-dossier v2/.
// Utilisation : node scripts/build-site.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pub = path.join(root, 'public');
const out = path.join(root, '_site');

fs.rmSync(out, { recursive: true, force: true });
// Version 1 à la racine
fs.cpSync(path.join(pub, 'v1'), out, { recursive: true });
// Moteur des voix réalistes pour la version 1 (il n'est pas stocké en double dans public/v1)
for (const d of ['ort', 'piper']) fs.cpSync(path.join(pub, 'vendor', d), path.join(out, 'vendor', d), { recursive: true });
// Deux applications installables côte à côte : la version 1 (à la racine) ne doit pas « englober » le
// dossier v2/. Son manifeste publié est limité à sa propre page (le code de public/v1 reste inchangé).
{
  const mf = path.join(out, 'manifest.webmanifest');
  const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
  Object.assign(m, { id: '/urgence18/', start_url: './index.html', scope: './index.html' });
  fs.writeFileSync(mf, JSON.stringify(m, null, 2));
}// Version 2 dans v2/
fs.cpSync(pub, path.join(out, 'v2'), { recursive: true, filter: (src) => path.relative(pub, src).split(path.sep)[0] !== 'v1' });

console.log('Site prêt dans _site : version 1 à la racine, version 2 dans v2/');
