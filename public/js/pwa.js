// Application installable (PWA) : installation, version, et mises à jour sans réinstaller.
// Principe : à chaque publication sur GitHub, sw.js change de numéro de version. Le navigateur
// télécharge la nouvelle version en arrière-plan ; on affiche alors « Mise à jour disponible ».
// Un clic sur « Mettre à jour » active la nouvelle version et recharge la page (la progression est conservée).
import { $, toast } from './util.js';

export const pwa = { version: null, build: null, notes: '', installed: false, canInstall: false, updateReady: false, reg: null };
let deferredPrompt = null;
let isBusy = () => false;

export async function initPWA(opts = {}) {
  if (opts.isBusy) isBusy = opts.isBusy;
  pwa.installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  try {
    const v = await (await fetch('version.json', { cache: 'no-store' })).json();
    Object.assign(pwa, { version: v.version, build: v.build, notes: v.notes, date: v.date });
  } catch { /* hors ligne : la version en cache s'affichera plus tard */ }

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; pwa.canInstall = true; updateInstallUI(); });
  window.addEventListener('appinstalled', () => { pwa.installed = true; pwa.canInstall = false; updateInstallUI(); toast('URGENCE 18 est installé sur cet appareil.', 'ok'); });
  document.addEventListener('click', (e) => { if (e.target.closest('button.pwa-install, .pwa-install button')) installApp(); });
  updateInstallUI();

  checkApk(); // appli Android : nouvelle version de l'APK à télécharger ?
  $('#btnUpdate')?.addEventListener('click', applyUpdate);
  $('#btnUpdateLater')?.addEventListener('click', () => $('#updateBar').classList.add('hidden'));

  if (!('serviceWorker' in navigator)) return pwa;
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    pwa.reg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(); });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (pwa.updateReady && !reloading) { reloading = true; location.reload(); } });
    // Vérifie régulièrement s'il y a du nouveau (et à chaque retour sur l'application)
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  } catch (e) { console.warn('Service worker non enregistré :', e.message); }
  return pwa;
}

// Les boutons « Installer » (classe pwa-install) sont visibles tant que le jeu n'est pas installé.
// Installer reste facultatif : le jeu se joue directement dans la page.
export function updateInstallUI() {
  for (const b of document.querySelectorAll('.pwa-install')) b.classList.toggle('hidden', pwa.installed);
}

async function showUpdate() {
  pwa.updateReady = true;
  if (document.getElementById('loginScreen')) { applyUpdate(); return; } // écran de connexion : rien en cours, on passe tout de suite à la nouvelle version
  try {
    const v = await (await fetch('version.json?n=' + Date.now(), { cache: 'no-store' })).json();
    $('#updateNotes').textContent = v.notes ? `— ${v.notes}` : '';
  } catch { /* rien */ }
  $('#updateBar').classList.remove('hidden');
}

export function applyUpdate() {
  const w = pwa.reg?.waiting;
  if (!w) { location.reload(); return; }
  if (isBusy() && !confirm('Un appel ou une intervention est en cours : la mise à jour va recharger le jeu et interrompre la partie en cours (votre progression XP est conservée). Continuer ?')) return;
  pwa.updateReady = true;
  w.postMessage('SKIP_WAITING');
}

export async function checkForUpdate() {
  if (!pwa.reg) { toast('Mises à jour automatiques indisponibles ici (ouvrez la version en ligne).', 'warn'); return; }
  try {
    await pwa.reg.update();
    if (pwa.reg.waiting || pwa.reg.installing) toast('Nouvelle version en cours de téléchargement…', 'ok');
    else toast('Vous avez déjà la dernière version.', 'ok');
  } catch { toast('Impossible de vérifier (pas de connexion ?).', 'warn'); }
}

export async function installApp() {
  if (!deferredPrompt) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    toast(ios ? 'Sur iPhone : bouton Partager ⬆ puis « Sur l\'écran d\'accueil ».' : 'Utilisez le menu du navigateur (⋮) puis « Installer l\'application » / « Ajouter à l\'écran d\'accueil ».', 'warn');
    return;
  }
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice.catch(() => null);
  if (choice?.outcome === 'accepted') { pwa.installed = true; updateInstallUI(); }
  deferredPrompt = null; pwa.canInstall = false;
}

export function versionLabel() {
  if (!pwa.version) return 'inconnue';
  const dev = !pwa.build || pwa.build.startsWith('__');
  return `${pwa.version}${dev ? ' (développement local)' : ` · ${pwa.build.slice(0, 7)}`}${pwa.date && !pwa.date.startsWith('__') ? ` · ${pwa.date}` : ''}`;
}

// ---------- Appli Android (APK) ----------
// L'appli ouvre le jeu avec « ?apk=N » (N = numéro de version de l'APK). Le jeu lui-même se met à jour
// tout seul (c'est le site) ; si une nouvelle APK est publiée sur la page de téléchargement (../app/),
// on propose de la télécharger : elle s'installe par-dessus l'ancienne, sans rien perdre.
export const APK_PAGE = '../app/';
export async function checkApk() {
  const q = new URLSearchParams(location.search).get('apk');
  if (q && /^\d+$/.test(q)) localStorage.setItem('u18-apk', q);
  const mine = Number(localStorage.getItem('u18-apk') || 0);
  if (!mine) return null; // pas dans l'appli Android
  try {
    const last = await (await fetch(`${APK_PAGE}apk.json?n=${Date.now()}`, { cache: 'no-store' })).json();
    if (Number(last.versionCode) > mine) {
      setTimeout(() => {
        const bar = document.createElement('div');
        bar.className = 'apk-bar';
        bar.innerHTML = `📲 Nouvelle version de l'appli Android (${last.versionName}). <a class="btn sm primary" href="${APK_PAGE}">Télécharger</a> <button class="btn sm ghost" type="button">Plus tard</button>`;
        bar.querySelector('button').onclick = () => bar.remove();
        document.body.append(bar);
      }, 3000);
    }
    return { mine, last: Number(last.versionCode) };
  } catch { return null; }
}