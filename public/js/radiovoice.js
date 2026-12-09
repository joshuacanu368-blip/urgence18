// Voix de la radio : les messages des engins et des centres sont lus à voix haute, avec le son d'un talkie-walkie
// (« kshhh » à l'ouverture, voix étroite et un peu saturée, souffle). Réglable dans ⚙ Paramètres.
// Les messages attendent que l'appelant ait fini sa phrase, pour ne pas parler en même temps que lui.
import { bus } from './util.js';
import { G } from './game.js';
import { neural, neuralReady, synthSegment, playRadio, squelch, stopRadio } from './neural.js';
import { parseVocal, voiceState } from './voice.js';
import { audioState, dispatchTones } from './audio.js';

export const radioVoice = { enabled: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sigles lus correctement (« V.S.A.V. », « F.P.T. »…)
const SAY = { VSAV: 'V.S.A.V.', FPT: 'F.P.T.', FPTL: 'F.P.T.L.', EPA: 'E.P.A.', VSR: 'V.S.R.', CCF: 'C.C.F.', VL: 'V.L.', VTU: 'V.T.U.', VPL: 'V.P.L.', PS: 'P.S.',
  SMUR: 'smur', SAMU: 'samu', AMBU: 'ambulance', HELI: 'hélico', BAC: 'bac', GEND: 'gendarmerie', PSIG: 'psig', RAID: 'raid', GIGN: 'G.I.G.N.', CTA: 'C.T.A.',
  CODIS: 'codis', DAE: 'D.A.E.', ACR: 'A.C.R.', PL: 'P.L.', OK: 'OK', SDIS: 'S.D.I.S.', PC: 'P.C.', RAS: 'R.A.S.' };
export function speakable(text) {
  return String(text)
    .replace(/\b(\d{4})-(\d{6})\b/g, (m, a, b) => `${+b.slice(-3)}`) // n° d'affaire : on ne lit que la fin
    .replace(/\b[A-Z]{2,5}\b/g, (w) => SAY[w] || (w.length <= 4 ? w.split('').join('.') + '.' : w))
    .replace(/\.\.+/g, '.').replace(/\s+/g, ' ').trim();
}
// Indicatif lisible : « VSAV 1 ARL » -> « V.S.A.V. 1 d'Arles »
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
    personas[from] = { gender, profile: 'calme', rate: 1.08, prenom: 'Radio', nom: from };
    // la voix « upmc » est la plus rapide à calculer : la radio répond sans délai ; chaque engin a son propre timbre
    if (neural.installed.upmc) personas[from].neural = { model: 'upmc', speaker: gender === 'f' ? 0 : 1, g: gender, f0: 0, speed: 0.95 + (h % 7) * 0.02, pitch: 0.92 + (h % 9) * 0.02 };
  }
  return personas[from];
}

const queue = [];
let busy = false, token = 0;
bus.on('radio', (msg) => {
  if (msg.kind === 'alerte' && !radioVoice.enabled && !audioState.muted) { dispatchTones(); return; } // voix coupée : les tonalités seules
  if (!radioVoice.enabled || audioState.muted || G.paused || msg.kind === 'cta') return;
  queue.push(msg);
  if (queue.length > 4) queue.splice(0, queue.length - 4); // on ne garde que les plus récents
  pump();
});

async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) {
      // laisser l'appelant finir sa phrase
      for (let w = 0; voiceState.speaking && w < 20000; w += 250) await wait(250);
      const m = queue.shift();
      if (Date.now() - m.t > 60000 || !radioVoice.enabled) continue;
      await say(m, token);
      await wait(500);
    }
  } finally { busy = false; }
}

async function say(m, my) {
  const alerte = m.kind === 'alerte';
  let text, p;
  if (alerte) {
    // haut-parleur de la caserne : tonalités puis annonce des départs
    text = speakable(m.speech || m.text);
    p = persona(`Alerte ${m.station || ''}`);
    await wait(dispatchTones());
  } else {
    const isCentre = /^Centre /.test(m.from);
    const who = isCentre ? m.from.replace(/^Centre /, 'Centre ') : callsign(m.from);
    // l'engin ne répète pas son propre nom, et les autres indicatifs sont dits en entier (« V.S.A.V. 2 de Tarascon »)
    const body = String(m.text).split(m.from).join('').replace(/^[\s,.:;-]+/, '')
      .replace(/\b([A-Z]{2,5}) (\d+) ([A-Z]{3})\b/g, (id) => callsign(id));
    text = speakable(`${who} pour le C.T.A. ${body}`).replace(/\bC\.T\.A\. pour le C\.T\.A\./, 'C.T.A.');
    p = persona(m.from);
    await wait(squelch(true));
  }
  if (my !== token) return;
  if (neuralReady()) {
    try {
      const segs = parseVocal(text).filter((s) => s.kind === 'say');
      const jobs = segs.map((s) => synthSegment(s, p, 35, {}));
      jobs.forEach((j) => j.catch(() => {}));
      for (let i = 0; i < segs.length; i++) {
        const r = await jobs[i];
        if (my !== token) return;
        await playRadio(r, segs[i]);
        await wait(90);
      }
      squelch();
      radioVoice.last = { text, engine: 'neural', at: Date.now() };
      return;
    } catch { /* voix de l'appareil en secours */ }
  }
  if (!('speechSynthesis' in window) || voiceState.speaking) { squelch(); return; }
  await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.rate = 1.15; u.pitch = p.gender === 'f' ? 1.1 : 0.85; u.volume = 0.8;
    const fr = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
    if (fr.length) u.voice = fr[from2idx(m.from, fr.length)];
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    u.onend = u.onerror = fin; setTimeout(fin, 1500 + text.length * 90);
    speechSynthesis.speak(u);
  });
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
