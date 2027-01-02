// Voix de la radio : les messages des engins et des centres sont lus à voix haute, avec le son d'un talkie-walkie
// (« kshhh » à l'ouverture, voix étroite et un peu saturée, souffle). Réglable dans ⚙ Paramètres.
// Les messages attendent que l'appelant ait fini sa phrase, pour ne pas parler en même temps que lui.
import { bus } from './util.js';
import { G } from './game.js';
import { neuralReady, synthSegment, playRadio, squelch, stopRadio, radioVoiceFor, onAir } from './neural.js';
import { parseVocal, voiceState } from './voice.js';
import { audioState, dispatchTones } from './audio.js';
import { tuned, hears } from './channels.js';

export const radioVoice = { enabled: false };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sigles épelés lettre par lettre, bien détachés : « F.P.T. » était lu « èfpété » (on entendait « PS »).
// On écrit le nom de chaque lettre, séparé par une virgule : « èf, pé, té, » → trois lettres nettes.
const LETTRE = { A: 'a', B: 'bé', C: 'cé', D: 'dé', E: 'eu', F: 'èf', G: 'jé', H: 'ache', I: 'i', J: 'ji', K: 'ka', L: 'èl', M: 'èm', N: 'ène', O: 'o', P: 'pé', Q: 'ku', R: 'ère', S: 'èss', T: 'té', U: 'u', V: 'vé', W: 'double vé', X: 'ixe', Y: 'i grec', Z: 'zède' };
export const spell = (w) => `${w.split('').map((c) => LETTRE[c] || c).join(', ')},`;
// Engins : VRAIE épellation, une lettre à la fois avec une petite pause entre chaque (« Vé. Èsse. A. Vé. »).
// Chaque lettre est un petit morceau de phrase à elle seule : la voix dit bien le son de la lettre, sans les coller.
const NOM_LETTRE = { A: 'A', B: 'Bé', C: 'Cé', D: 'Dé', E: 'Eu', F: 'Èffe', G: 'Jé', H: 'Ache', I: 'I', J: 'Ji', K: 'Ka', L: 'Èle', M: 'Ème', N: 'Ène', O: 'O', P: 'Pé', Q: 'Ku', R: 'Ère', S: 'Èsse', T: 'Té', U: 'U', V: 'Vé', W: 'Double vé', X: 'Ixe', Y: 'I grec', Z: 'Zède' };
export const spellVehicle = (w) => `. ${w.split('').map((c) => NOM_LETTRE[c] || c).join('. ')}.`;
const VEHICULES = new Set(['VSAV', 'FPT', 'FPTL', 'FPTSR', 'EPA', 'EPSA', 'CCF', 'CCFM', 'CCGC', 'VSR', 'VL', 'VLHR', 'VLI', 'VTU', 'VPI', 'VID', 'VLM', 'EPC', 'CEMC', 'VSS', 'VLR', 'PC']);
// Chaque lettre dite comme dans l'alphabet, une par une, avec son nom : VSAV -> « Vé. Èsse. Ah. Vé. »
// Chaque lettre est une petite phrase à elle seule : la voix ne peut ni les coller ni en avaler une.
// Le « A » est écrit « Ah » : écrit « A » tout seul, la voix l'avalait (VSAV devenait « VSV »).
const LETTRE_ENGIN = { ...NOM_LETTRE, A: 'Ah' };
export const letters = (w) => `. ${w.split('').map((c) => LETTRE_ENGIN[c] || c).join('. ')}. `;
// autres sigles (CTA, PLS…) : épelés d'un seul trait, pour ne pas couper la phrase
const LETTRE_SIGLE = { ...Object.fromEntries(Object.entries(NOM_LETTRE).map(([k, v]) => [k, v.toLowerCase()])), A: 'a', S: 'èss', F: 'èf', L: 'èl', M: 'èm', N: 'èn', R: 'èr' };
const sigle = (w) => w.split('').map((c) => LETTRE_SIGLE[c] || c).join(', ');
const isVehicle = (w) => VEHICULES.has(w) || !!G?.vehicles?.some((v) => v.type === w);
const SAY = { SMUR: 'smur', SAMU: 'samu', AMBU: 'ambulance', HELI: 'hélico', BAC: 'bac', GEND: 'gendarmerie', PSIG: 'psig', RAID: 'raid', CODIS: 'codis', OK: 'OK', FEU: 'feu', STOP: 'stop', RAS: 'rien à signaler', NON: 'non', OUI: 'oui', SDIS: 'sdis' };
export function speakable(text) {
  return String(text)
    .replace(/\b(\d{4})-(\d{6})\b/g, (m, a, b) => `${+b.slice(-3)}`) // n° d'affaire : on ne lit que la fin
    // tous les sigles (engins, CTA, GIGN, PLS…) : lettre par lettre, comme quand on récite l'alphabet
    .replace(/\b[A-Z]{2,5}\b/g, (w) => SAY[w] || (isVehicle(w) || w.length <= 4 ? letters(w) : w))
    .replace(/,\s*([.,;:!?])/g, '$1').replace(/\s+\./g, '.').replace(/([:;])\./g, '$1').replace(/\.\.+/g, '.').replace(/^\.\s*/, '').replace(/\s+/g, ' ').trim();
}// Indicatif lisible : « VSAV 1 ARL » -> « V.S.A.V. 1 d'Arles »
export function callsign(from) {
  const v = G.vehicles.find((x) => x.id === from);
  if (!v) return speakable(from);
  const st = G.stations.find((s) => s.id === v.station);
  const num = from.split(' ')[1] || '';
  const ville = st?.commune ? (/^[AEIOUÉÈ]/i.test(st.commune) ? `d'${st.commune}` : `de ${st.commune}`) : '';
  return `${SAY[v.type] || speakable(v.type)} ${num} ${ville}`.trim();
}

// Chaque engin a toujours la même voix
const personas = {};
function persona(from) {
  if (!personas[from]) {
    let h = 0; for (const ch of from) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const gender = h % 4 === 0 ? 'f' : 'm';
    personas[from] = { gender, h, profile: 'calme', rate: 0.94, prenom: 'Radio', nom: from };
  }
  // chaque engin garde toujours la même voix et son propre timbre (choisie parmi les voix installées)
  if (!personas[from].neural && neuralReady()) {
    const v = radioVoiceFor(from, personas[from].gender);
    if (v) personas[from].neural = { ...v, speed: 1 + (personas[from].h % 5) * 0.015, pitch: 0.95 + (personas[from].h % 9) * 0.012 };
  }
  return personas[from];
}

// File d'attente de la radio :
//  - les alertes de caserne passent en priorité et ne sont jamais jetées ;
//  - les autres messages : on garde les 6 plus récents, lus dans l'ordre ;
//  - chaque message est entièrement préparé avant d'être lu (pas de trous au milieu d'une phrase) ;
//  - si l'appelant parle, la radio attend qu'il ait fini au lieu de sauter le message.
const queue = [];
let busy = false, token = 0;
// on entend : la voix radio activée (selon le canal écouté), et toujours une équipe qui répond à l'opérateur
// le trafic tactique d'une intervention (tactical.js) ne s'entend que si on écoute ce canal-là (pas sur le canal commun)
const audible = (m) => !audioState.radioOnPhone && !audioState.muted && (m.direct || (radioVoice.enabled && (m.kind === 'alerte' || !m.ch || (m.kind === 'tactique' ? tuned.pc === m.ch : hears(tuned.pc, m)))));
bus.on('radio', (msg) => {
  if (audioState.radioOnPhone) return; // la radio passe par le téléphone
  if (msg.kind === 'alerte' && !radioVoice.enabled && !audioState.muted) { dispatchTones(); return; } // voix coupée : les tonalités seules
  if (!audible(msg) || msg.kind === 'cta' || msg.mute) return;
  if (msg.kind === 'alerte') {
    const i = queue.findIndex((m) => m.kind !== 'alerte');
    queue.splice(i < 0 ? queue.length : i, 0, msg);
  } else {
    queue.push(msg);
    const others = queue.filter((m) => m.kind !== 'alerte');
    if (others.length > 6) queue.splice(queue.indexOf(others[0]), 1);
  }
  pump();
});

const maxAge = (m) => (m.kind === 'alerte' ? 180000 : 90000);
const prepared = new WeakMap(); // message -> synthèse en cours ou terminée

async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) {
      const m = queue[0];
      prepare(m); prepare(queue[1]); // on prépare aussi le suivant pendant que celui-ci est lu
      // pause du jeu : on attend la reprise
      while (G.paused && radioVoice.enabled) await wait(400);
      queue.shift();
      if (Date.now() - m.t > maxAge(m) || !audible(m)) continue;
      const my = token;
      await onAir(() => say(m, my));
      await wait(450);
    }
  } finally { busy = false; }
}

export function textOf(m) {
  if (m.kind === 'alerte') return speakable(m.speech || m.text);
  const isCentre = /^Centre /.test(m.from);
  const who = isCentre ? m.from : callsign(m.from);
  // l'engin ne répète pas son propre nom, et les autres indicatifs sont dits en entier (« V.S.A.V. 2 de Tarascon »)
  const body = String(m.text).split(m.from).join('').replace(/^[\s,.:;-]+/, '')
    .replace(/\b([A-Z]{2,5}) (\d+) ([A-Z]{3})\b/g, (id) => callsign(id));
  if (m.chat || m.direct) return speakable(`${who}. ${body}`);
  return speakable(`${who} pour le CTA. ${body}`);
}
const personaOf = (m) => persona(m.kind === 'alerte' ? `Alerte ${m.station || ''}` : m.from);

// Synthèse de tout le message à l'avance (avec un délai maximum : sinon, voix de l'appareil)
function prepare(m) {
  if (!m || prepared.has(m) || !neuralReady()) return;
  const text = textOf(m), p = personaOf(m);
  const segs = parseVocal(text).filter((s) => s.kind === 'say');
  const all = Promise.all(segs.map((s) => synthSegment(s, p, 35, {}))).then((rs) => rs.map((r, i) => ({ r, seg: segs[i] })));
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('trop long')), 20000));
  const job = Promise.race([all, timeout]);
  job.catch(() => {});
  prepared.set(m, job);
}

// Pour la radio du téléphone : morceaux de voix prêts à envoyer, et numéro de voix si le téléphone parle lui-même
export async function radioParts(m) {
  prepare(m);
  const parts = await prepared.get(m);
  if (!parts?.length) throw new Error('pas de voix');
  return parts.map(({ r, seg }) => ({ audio: r.audio, sampleRate: r.sampleRate, pitch: r.p.pitch, gap: seg.text.length <= 12 ? 170 : 70 }));
}
export function voiceId(m) { const p = personaOf(m); return { h: p.h % 997, g: p.gender }; }

async function say(m, my) {
  const alerte = m.kind === 'alerte';
  const text = textOf(m), p = personaOf(m);
  let parts = null;
  if (neuralReady()) { prepare(m); try { parts = await prepared.get(m); } catch { parts = null; } }
  if (my !== token) return;
  // laisser l'appelant finir sa phrase (au plus 25 s), puis la radio passe
  for (let w = 0; voiceState.speaking && w < 25000; w += 200) await wait(200);
  if (my !== token) return;
  // haut-parleur de la caserne : tonalités puis annonce ; radio : « kshhh » d'ouverture
  await wait(alerte ? dispatchTones() : squelch(true));
  if (parts) {
    for (const { r, seg } of parts) {
      if (my !== token) return;
      await playRadio(r, seg);
      await wait(seg.text.length <= 12 ? 170 : 70); // lettres épelées : petite pause entre chaque
    }
    if (!alerte) squelch();
    radioVoice.last = { text, engine: 'neural', at: Date.now() };
    return;
  }
  // voix de l'appareil en secours : elle est partagée avec l'appelant, on attend donc qu'il se taise
  if (!('speechSynthesis' in window)) { squelch(); return; }
  for (let w = 0; (voiceState.speaking || speechSynthesis.speaking) && w < 30000; w += 200) await wait(200);
  if (my !== token) return;
  const pieces = parseVocal(text).filter((s) => s.kind === 'say').map((s) => s.text);
  for (const piece of pieces.length ? pieces : [text]) {
  if (my !== token) return;
  await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(piece);
    u.lang = 'fr-FR'; u.rate = 0.98; u.pitch = p.gender === 'f' ? 1.1 : 0.85; u.volume = 0.8;
    const fr = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
    if (fr.length) u.voice = fr[from2idx(m.from, fr.length)];
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    u.onend = u.onerror = fin; setTimeout(fin, 1200 + piece.length * 90);
    speechSynthesis.speak(u);
  });
  await wait(piece.length <= 12 ? 170 : 60);
  }
  squelch();
  radioVoice.last = { text, engine: 'system', at: Date.now() };
}
const from2idx = (s, n) => { let h = 7; for (const ch of s) h = (h * 17 + ch.charCodeAt(0)) >>> 0; return h % n; };

export function stopRadioVoice() { token++; queue.length = 0; stopRadio(); }
export function testRadioVoice() {
  const v = G.vehicles.find((x) => x.type === 'VSAV') || G.vehicles[0];
  const m = { from: v?.id || 'VSAV 1 ARL', text: 'Sur les lieux. Une victime consciente, on fait le bilan et on vous rappelle.', t: Date.now() };
  queue.push(m); pump();
}
