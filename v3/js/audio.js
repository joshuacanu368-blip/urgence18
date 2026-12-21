// Sons synthétisés localement (Web Audio) : sonnerie française, bips radio, alertes. Aucun fichier externe.
let ctx;
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
export const audioState = { volume: 0.5, muted: false, ringSound: 'console', caserneSound: 'alarme', radioOnPhone: false };

function tone(freqs, dur, { type = 'sine', gain = 0.12, at = 0 } = {}) {
  if (audioState.muted) return;
  const a = ac();
  const t0 = a.currentTime + at;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain * audioState.volume * 2, t0 + 0.02);
  g.gain.setValueAtTime(gain * audioState.volume * 2, t0 + dur - 0.03);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  g.connect(a.destination);
  for (const f of [].concat(freqs)) {
    const o = a.createOscillator();
    o.type = type; o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + dur + 0.05);
  }
}

// Sonnerie : 440 Hz modulée, 1,5 s de sonnerie / 3,5 s de silence (cadence française).
// Si l'opérateur est déjà en ligne : simple « double bip » discret de signal d'appel (comme un téléphone en double appel).
let ringTimer = null, ringMode = null;
// Sonneries du téléphone, au choix dans les Réglages
export const RING_SOUNDS = {
  console: { label: 'Console de CTA (trille électronique)', every: 2600, play: () => {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) tone(i % 2 ? 1180 : 940, 0.06, { type: 'triangle', gain: 0.06, at: r * 0.75 + i * 0.065 }); } },
  classique: { label: 'Téléphone classique', every: 3000, play: () => { for (let i = 0; i < 30; i++) tone([440, 480], 0.045, { type: 'square', gain: 0.05, at: i * 0.05 }); } },
  bureau: { label: 'Téléphone de bureau (double sonnerie)', every: 3200, play: () => {
    for (const s of [0, 0.55]) for (let i = 0; i < 9; i++) tone([1300, 1700], 0.025, { type: 'sine', gain: 0.05, at: s + i * 0.04 }); } },
  ancien: { label: 'Vieille sonnerie à cloche', every: 3400, play: () => {
    for (let i = 0; i < 24; i++) tone([1046, 2093, 3140], 0.035, { type: 'triangle', gain: 0.035, at: i * 0.05 }); } },
  douce: { label: 'Douce (trois notes)', every: 3200, play: () => { [659, 784, 988].forEach((f, i) => tone(f, 0.22, { gain: 0.06, at: i * 0.2 })); } },
};
const RINGS = {
  full: { get every() { return (RING_SOUNDS[audioState.ringSound] || RING_SOUNDS.console).every; }, play: () => (RING_SOUNDS[audioState.ringSound] || RING_SOUNDS.console).play() },
  waiting: { every: 5000, play: () => { tone(440, 0.16, { gain: 0.035 }); tone(440, 0.16, { gain: 0.035, at: 0.32 }); } },
};
export function previewRing(k) { try { ac().resume(); } catch {} (RING_SOUNDS[k] || RING_SOUNDS.console).play(); }
export function previewCaserne(k) { try { ac().resume(); } catch {} return (CASERNE_SOUNDS[k] || CASERNE_SOUNDS.alarme).play(); }
export function setRing(mode) {
  if (mode === ringMode) return;
  clearInterval(ringTimer); ringTimer = null; ringMode = mode;
  const r = RINGS[mode];
  if (!r) return;
  try { ac().resume(); } catch {}
  r.play();
  ringTimer = setInterval(r.play, r.every);
}
export function startRing() { setRing('full'); }
export function stopRing() { setRing(null); }
export const beep = {
  radio: () => { tone(1750, 0.12, { gain: 0.06 }); tone(1350, 0.1, { gain: 0.05, at: 0.13 }); },
  pickup: () => tone(880, 0.08, { gain: 0.06 }),
  hangup: () => { tone(480, 0.15, { gain: 0.06 }); tone(480, 0.15, { gain: 0.06, at: 0.3 }); },
  alert: () => { tone(960, 0.15, { type: 'triangle', gain: 0.08 }); tone(760, 0.15, { type: 'triangle', gain: 0.08, at: 0.18 }); },
  ok: () => { tone(660, 0.08, { gain: 0.06 }); tone(990, 0.12, { gain: 0.06, at: 0.09 }); },
  engage: () => { for (let i = 0; i < 3; i++) tone(1200, 0.07, { type: 'square', gain: 0.04, at: i * 0.12 }); },
};
// Alerte en caserne (façon « station tones » des casernes américaines) : carillon montant puis deux longues tonalités.
// Renvoie la durée en ms pour enchaîner l'annonce vocale.
export function dispatchTones() {
  if (audioState.muted) return 0;
  try { ac().resume(); } catch {}
  [523, 659, 784].forEach((f, i) => tone([f, f * 2], 0.32, { type: 'triangle', gain: 0.07, at: i * 0.26 }));
  tone(853, 0.9, { gain: 0.05, at: 1.0 });
  tone(960, 1.1, { gain: 0.05, at: 1.92 });
  return 3150;
}
// Carillon d'alerte de la caserne (haut-parleur de la remise) : trois coups de gong courts, clairs, qui résonnent.
// Plus court et plus simple que l'ancienne sirène : on entend tout de suite l'annonce des départs après.
function gong(f, at, dur = 1.1, gain = 0.09) {
  const a = ac(), t0 = a.currentTime + at, out = a.createGain();
  out.gain.setValueAtTime(0.0001, t0); out.gain.exponentialRampToValueAtTime(gain * (0.4 + audioState.volume), t0 + 0.012);
  out.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  out.connect(a.destination);
  for (const [m, g] of [[1, 1], [2.01, 0.35], [3.02, 0.12]]) {
    const o = a.createOscillator(), og = a.createGain(); o.type = 'sine'; o.frequency.value = f * m; og.gain.value = g;
    o.connect(og); og.connect(out); o.start(t0); o.stop(t0 + dur + 0.05);
  }
}
// Son filtré (plus « haut-parleur » qu'un oscillateur nu) : fréquence fixe ou glissante
function horn(freqs, at, dur, { type = 'sawtooth', gain = 0.05, cut = 2400, to = null } = {}) {
  const a = ac(), t0 = a.currentTime + at, g = a.createGain(), lp = a.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = cut;
  const lvl = gain * (0.4 + audioState.volume) * 1.6;
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(lvl, t0 + 0.03);
  g.gain.setValueAtTime(lvl, t0 + dur - 0.05); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  lp.connect(g); g.connect(a.destination);
  for (const f of [].concat(freqs)) {
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (to) o.frequency.linearRampToValueAtTime(f * to, t0 + dur);
    o.connect(lp); o.start(t0); o.stop(t0 + dur + 0.05);
  }
}
// Sonneries d'alerte de la caserne, au choix dans les Réglages. Chacune renvoie sa durée (ms).
export const CASERNE_SOUNDS = {
  alarme: { label: 'Alarme de remise (bitonal + ding-dong)', play: () => {
    for (let i = 0; i < 3; i++) { horn([622, 933], i * 0.62, 0.3, { gain: 0.045 }); horn([466, 699], i * 0.62 + 0.31, 0.3, { gain: 0.045 }); }
    gong(988, 1.95, 1.0, 0.08); gong(784, 2.35, 1.4, 0.08); return 3300; } },
  deuxtons: { label: 'Deux-tons pompiers (pin-pon)', play: () => {
    for (let i = 0; i < 3; i++) { horn(435, i * 1.0, 0.5, { type: 'square', gain: 0.035, cut: 1800 }); horn(651, i * 1.0 + 0.5, 0.5, { type: 'square', gain: 0.035, cut: 1800 }); }
    return 3150; } },
  sirene: { label: 'Sirène courte (montée / descente)', play: () => {
    horn(480, 0, 1.1, { type: 'triangle', gain: 0.06, to: 2.2, cut: 3000 }); horn(1056, 1.1, 1.0, { type: 'triangle', gain: 0.06, to: 0.45, cut: 3000 }); return 2300; } },
  bips: { label: 'Bips électroniques (bip-bip-bip)', play: () => {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) horn(2100, r * 0.62 + i * 0.13, 0.09, { type: 'square', gain: 0.03, cut: 4000 });
    return 2050; } },
  carillon: { label: 'Carillon (gong, version précédente)', play: () => { gong(880, 0); gong(880, 0.32); gong(660, 0.64, 1.4); return 1500; } },
};
export function stationChime() {
  if (audioState.muted) return 0;
  try { ac().resume(); } catch {}
  return (CASERNE_SOUNDS[audioState.caserneSound] || CASERNE_SOUNDS.alarme).play();
}
export const unlockAudio =() => { try { ac().resume(); } catch {} };

// Tonalité de retour d'appel (quand l'opérateur rappelle quelqu'un) : 440 Hz, 1,5 s toutes les 5 s
let ringbackTimer = null;
export function ringback(on) {
  clearInterval(ringbackTimer); ringbackTimer = null;
  if (!on || audioState.muted) return;
  try { ac().resume(); } catch {}
  const play = () => tone(440, 1.5, { gain: 0.035 });
  play(); ringbackTimer = setInterval(play, 5000);
}

// Bruits de fond entendus au téléphone quand les secours arrivent (filtre « ligne téléphonique »)
function lineOut(a, peak, at, dur, fadeIn = 0.6) {
  const g = a.createGain(), t0 = a.currentTime + at;
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak * (0.4 + audioState.volume), t0 + Math.min(fadeIn, dur * 0.6));
  g.gain.setValueAtTime(peak * (0.4 + audioState.volume), t0 + dur - 0.6); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  g.connect(phoneLine(a));
  return g;
}
// Sirène deux-tons qui approche (near = 0 : lointaine, 1 : tout près)
export function phoneSiren(dur = 5, near = 0.5) {
  if (audioState.muted) return 0;
  try { ac().resume(); } catch {}
  const a = ac(), g = lineOut(a, 0.03 + near * 0.07, 0, dur, dur * 0.7);
  const o = a.createOscillator(); o.type = 'square';
  const t0 = a.currentTime;
  for (let t = 0, i = 0; t < dur; t += 0.5, i++) o.frequency.setValueAtTime(i % 2 ? 651 : 435, t0 + t);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400 + near * 900;
  o.connect(lp); lp.connect(g); o.start(t0); o.stop(t0 + dur + 0.05);
  return dur * 1000;
}
// Hélicoptère : battements sourds des pales
export function phoneRotor(dur = 5, near = 0.6) {
  if (audioState.muted) return 0;
  try { ac().resume(); } catch {}
  const a = ac(), g = lineOut(a, 0.1 + near * 0.15, 0, dur, dur * 0.6);
  const src = a.createBufferSource(); src.buffer = noiseBuffer(a); src.loop = true;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
  const am = a.createGain(); am.gain.value = 0.15;
  const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = 17; lg.gain.value = 0.85;
  lfo.connect(lg); lg.connect(am.gain);
  src.connect(lp); lp.connect(am); am.connect(g);
  const t0 = a.currentTime; src.start(t0); src.stop(t0 + dur + 0.05); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
  return dur * 1000;
}

// ---------------------------------------------------------------------------
// Bruits humains synthétisés (souffle filtré + légère voix) : soupir, inspiration, sanglot…
// Rien n'est téléchargé : tout est fabriqué ici, avec un filtre « ligne téléphonique ».
// ---------------------------------------------------------------------------
let noiseBuf = null;
function noiseBuffer(a) {
  if (noiseBuf) return noiseBuf;
  const len = a.sampleRate * 3, b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; brown = (brown + 0.02 * w) / 1.02; d[i] = w * 0.35 + brown * 3.2; }
  return (noiseBuf = b);
}
function phoneLine(a) {
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
  hp.connect(lp); lp.connect(a.destination);
  return hp;
}
// Une bouffée d'air : bruit filtré dont la couleur glisse (from → to), enveloppe en cloche,
// avec éventuellement une composante voisée (« haaa ») à la hauteur f0 → f0to.
function puff(at, dur, { from = 1000, to = from, q = 0.9, peak = 0.25, attack = 0.3, voiced = 0, f0 = 150, f0to = f0, vib = 0 } = {}) {
  const a = ac(), t0 = a.currentTime + at, level = (0.45 + audioState.volume) * 0.9, dest = phoneLine(a);
  const env = (g, p) => {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(p * level, t0 + dur * attack);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
  };
  const src = a.createBufferSource(); src.buffer = noiseBuffer(a);
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t0); bp.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = a.createGain(); env(g, peak);
  src.connect(bp); bp.connect(g); g.connect(dest);
  src.start(t0, Math.random() * 2); src.stop(t0 + dur + 0.05);
  if (voiced > 0) {
    const o = a.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0to, t0 + dur);
    if (vib) { // tremblement (sanglot)
      const lfo = a.createOscillator(), lg = a.createGain(); lfo.frequency.value = 7 + Math.random() * 3; lg.gain.value = f0 * vib;
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
    }
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    const vg = a.createGain(); env(vg, peak * voiced * 0.35);
    o.connect(lp); lp.connect(vg); vg.connect(dest);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
}

// Joue un bruit humain et renvoie sa durée (ms) pour caler la suite de la phrase.
export function vocalSound(kind, gender = 'm', intensity = 1) {
  if (audioState.muted) return 0;
  try { ac().resume(); } catch {}
  const f = gender === 'f';
  const f0 = (f ? 210 : 115) * (0.9 + Math.random() * 0.2);
  const r = (x) => x * (0.85 + Math.random() * 0.3);
  const k = intensity;
  switch (kind) {
    case 'soupir': { // inspiration puis long souffle agacé, un peu voisé
      const i = r(0.42), e = r(1.05);
      puff(0, i, { from: 1300, to: 1800, peak: 0.1 * k, attack: 0.8 });
      puff(i + 0.06, e, { from: 1100, to: 520, peak: 0.3 * k, attack: 0.12, voiced: 0.5, f0, f0to: f0 * 0.72 });
      return (i + 0.06 + e) * 1000;
    }
    case 'inspire': { // inspiration brusque (stress, surprise)
      const d = r(0.3);
      puff(0, d, { from: 1500, to: 2500, q: 1.2, peak: 0.24 * k, attack: 0.75, voiced: 0.12, f0: f0 * 1.4, f0to: f0 * 1.7 });
      return d * 1000 + 40;
    }
    case 'souffle': { // soulagement
      const d = r(0.85);
      puff(0, d, { from: 900, to: 450, peak: 0.24, attack: 0.18, voiced: 0.3, f0: f0 * 0.95, f0to: f0 * 0.75 });
      return d * 1000;
    }
    case 'respire': { // halètement
      let t = 0;
      for (let n = 0; n < 2; n++) {
        puff(t, 0.2, { from: 1600, to: 2100, peak: 0.16 * k, attack: 0.7 }); t += 0.24;
        puff(t, 0.26, { from: 1200, to: 800, peak: 0.18 * k, attack: 0.2, voiced: 0.15, f0 }); t += 0.3;
      }
      return t * 1000;
    }
    case 'sanglot': { // reniflements saccadés + gémissement tremblant
      let t = 0;
      for (let n = 0; n < 3; n++) { puff(t, 0.11, { from: 1700, to: 2300, q: 1.4, peak: 0.2 * k, attack: 0.6, voiced: 0.35, f0: f0 * 1.5, f0to: f0 * 1.6 }); t += 0.15 + Math.random() * 0.05; }
      puff(t + 0.05, 0.55, { from: 900, to: 600, peak: 0.2 * k, attack: 0.25, voiced: 0.9, f0: f0 * 1.45, f0to: f0 * 1.05, vib: 0.05 });
      return (t + 0.62) * 1000;
    }
    case 'tss': { // claquement de langue agacé
      puff(0, 0.035, { from: 3200, to: 3000, q: 2, peak: 0.35, attack: 0.1 });
      puff(0.16, 0.035, { from: 3200, to: 3000, q: 2, peak: 0.3, attack: 0.1 });
      return 300;
    }
    case 'toux': {
      puff(0, 0.17, { from: 700, to: 500, q: 0.7, peak: 0.4, attack: 0.08, voiced: 0.6, f0: f0 * 0.9, f0to: f0 * 0.7 });
      puff(0.28, 0.14, { from: 650, to: 480, q: 0.7, peak: 0.3, attack: 0.08, voiced: 0.5, f0: f0 * 0.85, f0to: f0 * 0.7 });
      return 520;
    }
    default: return 0;
  }
}
