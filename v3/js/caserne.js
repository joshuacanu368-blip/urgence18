// Alerte en caserne : quand des engins sont engagés, le haut-parleur de leur caserne sonne
// (trois coups de gong) puis annonce « Départ FPT 1, départ VSAV 1 ». Ce n'est PAS la radio :
// son propre son (sonorisation de la remise des engins), son propre bandeau à l'écran.
import { bus, el } from './util.js';
import { G } from './game.js';
import { audioState, stationChime } from './audio.js';
import { neuralReady, synthSegment, playHall, radioVoiceFor, onAir } from './neural.js';
import { parseVocal, voiceState } from './voice.js';
import { speakable } from './radiovoice.js';

export const caserne = { enabled: true, log: [] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const queue = [];
let busy = false;

bus.on('caserne', (a) => {
  caserne.log.push(a);
  if (caserne.log.length > 50) caserne.log.shift();
  showBanner(a);
  if (audioState.muted || audioState.radioOnPhone) return; // téléphone connecté : l'annonce se fait sur la radio du téléphone
  queue.push(a);
  pump();
});

async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) {
      const a = queue.shift();
      if (Date.now() - a.t > 300000 || audioState.radioOnPhone) continue; // une alerte n'est jamais perdue (sauf vraiment très vieille)
      await onAir(() => announce(a));
      await wait(400);
    }
  } finally { busy = false; }
}

function persona(a) {
  const p = { gender: 'm', profile: 'calme', rate: 1, prenom: 'Caserne', nom: a.station };
  const v = neuralReady() && radioVoiceFor(`Caserne ${a.station}`, 'm');
  if (v) p.neural = { ...v, pitch: 1, speed: (v.speed || 1) * 0.97 };
  return p;
}

async function announce(a) {
  const text = speakable(a.speech);
  // la synthèse commence pendant le gong : l'annonce suit sans blanc
  let job = null;
  if (caserne.enabled && neuralReady()) {
    const p = persona(a);
    const segs = parseVocal(text).filter((s) => s.kind === 'say');
    job = Promise.all(segs.map((s) => synthSegment(s, p, 30, {}).then((r) => (r ? { ...r, short: s.text.length <= 12 } : r)))).catch(() => null);
  }
  // si l'appelant parle, on attend qu'il ait fini sa phrase (sinon on n'entend pas les départs)
  for (let w = 0; voiceState.speaking && w < 15000; w += 200) await wait(200);
  await wait(stationChime());
  if (!caserne.enabled) return;
  const parts = job && (await Promise.race([job, wait(25000).then(() => null)]));
  if (parts) {
    for (const r of parts) { await playHall(r); await wait(r.short ? 200 : 120); }
    caserne.last = { text, engine: 'neural', at: Date.now() };
    return;
  }
  // voix de l'appareil (partagée avec l'appelant : on attend qu'il se taise)
  if (!('speechSynthesis' in window)) return;
  for (let w = 0; (voiceState.speaking || speechSynthesis.speaking) && w < 20000; w += 200) await wait(200);
  await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.rate = 1.05; u.pitch = 0.9; u.volume = 0.9;
    const fr = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
    if (fr.length) u.voice = fr[0];
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    u.onend = u.onerror = fin; setTimeout(fin, 2000 + text.length * 90);
    speechSynthesis.speak(u);
  });
  caserne.last = { text, engine: 'system', at: Date.now() };
}

// Bandeau « ALERTE CASERNE » en haut de l'écran pendant quelques secondes
let box = null;
function showBanner(a) {
  box ||= document.body.appendChild(el('div', { id: 'caserneBanners', class: 'caserne-banners' }));
  const b = el('div', { class: `caserne-banner ${a.renfort ? 'renfort' : ''}` },
    el('div', { class: 'cb-st' }, `ALERTE · ${a.stationName}`),
    el('div', { class: 'cb-dep' }, a.units.map((u) => el('span', {}, u))),
    el('div', { class: 'cb-mot' }, `${a.renfort ? 'Renfort — ' : ''}${a.motif}${a.lieu ? ` · ${a.lieu}` : ''}`));
  box.prepend(b);
  while (box.children.length > 3) box.lastChild.remove();
  setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 600); }, 15000);
}

export function testCaserne() {
  bus.emit('caserne', { t: Date.now(), station: 'TEST', stationName: G.stations.find((s) => s.service === 'pompiers')?.nom || 'Centre de secours', units: ['FPT 1', 'VSAV 1'], motif: 'Essai', lieu: '', speech: 'Départ FPT 1, départ VSAV 1. Essai du haut-parleur.' });
}
