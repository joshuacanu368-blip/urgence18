// Prépare le site publié sur GitHub Pages dans le dossier _site :
// - la version 1 (copie figée dans public/v1) à l'adresse principale, comme avant ;
// - la version 2 (le reste de public/) dans le sous-dossier v2/ ;
// - la version 3 « Ma ville » (dossier v3/, application séparée) dans le sous-dossier v3/.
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
}
// Le service worker de la version 1 (portée : tout le site) ne doit répondre que pour la v1 : il laisse passer
// la v2, la V3 et la page de téléchargement de l'appli Android (sinon il y affichait la page de la v1).
{
  const sw = path.join(out, 'sw.js');
  const s = fs.readFileSync(sw, 'utf8');
  const a = 'if (/\\/v2(\\/|$)/.test(url.pathname)) return;';
  if (!s.includes(a)) throw new Error('sw.js de la v1 : ligne v2 introuvable');
  fs.writeFileSync(sw, s.replace(a, 'if (/\\/(v2|v3|app)(\\/|$)/.test(url.pathname)) return;'));
}
// Version 2 dans v2/
fs.cpSync(pub, path.join(out, 'v2'), { recursive: true, filter: (src) => path.relative(pub, src).split(path.sep)[0] !== 'v1' });

// Version 3 dans v3/ (son propre code ; le moteur des voix réalistes est le même que la v2)
fs.cpSync(path.join(root, 'v3'), path.join(out, 'v3'), { recursive: true });
for (const d of ['ort', 'piper']) fs.cpSync(path.join(pub, 'vendor', d), path.join(out, 'v3', 'vendor', d), { recursive: true });

// Page de téléchargement de l'appli Android (APK) dans app/
fs.cpSync(path.join(root, 'download'), path.join(out, 'app'), { recursive: true });

// Radio portative de la V3 (page du téléphone) dans app/radio/ : hors de portée des caches des trois jeux, toujours à jour
fs.cpSync(path.join(root, 'radio'), path.join(out, 'app', 'radio'), { recursive: true });

console.log('Site prêt dans _site : version 1 à la racine, version 2 dans v2/, version 3 dans v3/');
