// Met la dernière APK fabriquée (android/app/build/outputs/apk/release) sur la page de téléchargement :
// download/URGENCE18.apk + download/apk.json (numéro de version lu dans android/app/build.gradle).
// Les joueurs qui ont une APK plus ancienne voient alors « Nouvelle version de l'appli Android » dans le jeu.
// Étapes : 1) augmenter versionCode dans android/app/build.gradle  2) cd android ; gradlew assembleRelease
//          3) node scripts/publish-apk.mjs  4) commit + push
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle'), 'utf8');
const versionCode = Number(gradle.match(/versionCode\s+(\d+)/)[1]);
const versionName = gradle.match(/versionName\s+'([^']+)'/)[1];
const strings = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
if (!strings.includes(`apk=${versionCode}<`)) throw new Error(`launch_url doit se terminer par ?apk=${versionCode} (strings.xml)`);
const apk = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!fs.existsSync(apk)) throw new Error('APK introuvable : lancez d\'abord « gradlew assembleRelease » dans android/');
const dir = path.join(root, 'download');
fs.copyFileSync(apk, path.join(dir, 'URGENCE18.apk'));
const size = `${Math.round(fs.statSync(apk).size / 1024)} Ko`;
const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
fs.writeFileSync(path.join(dir, 'apk.json'), JSON.stringify({ versionCode, versionName, size, date }, null, 2) + '\n');
console.log(`APK ${versionName} (n° ${versionCode}, ${size}) prête dans download/`);
