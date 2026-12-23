// Sons de radio portative, fabriqués dans l'appareil (aucun enregistrement) : allumage, alternat, touches, alerte…
let c = null, out = null;
export const fx = { volume: 0.7 };
export function ctx() {
  if (!c) {
    c = new (window.AudioContext || window.webkitAudioContext)();
    // petit haut-parleur de radio : pas de graves, aigus coupés, légère saturation
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    const sh = c.createWaveShaper(); const k = new Float32Array(1024); for (let i = 0; i < 1024; i++) k[i] = Math.tanh((i / 511.5 - 1) * 2.2) / Math.tanh(2.2); sh.curve = k;
    out = c.createGain(); hp.connect(lp); lp.connect(sh); sh.connect(out); out.connect(c.destination);
    out.input = hp;
  }
  if (c.state !== 'running') c.resume().catch(() => {});
  out.gain.value = fx.volume;
  return c;
}
export const speaker = () => { ctx(); return out.input; };
export const setVolume = (v) => { fx.volume = v; if (out) out.gain.value = v; };

function tone(f, at, dur, { gain = 0.3, type = 'sine', to = null } = {}) {
  const a = ctx(), t = a.currentTime + 0.01 + at, g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006);
  g.gain.setValueAtTime(gain, t + Math.max(0.008, dur - 0.008)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  g.connect(speaker());
  for (const x of [].concat(f)) { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(x, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); o.connect(g); o.start(t); o.stop(t + dur + 0.02); }
}
let nb = null;
export function noise(at, dur, gain = 0.2, fade = false) {
  const a = ctx();
  if (!nb) { nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + 0.01 + at, s = a.createBufferSource(), g = a.createGain(); s.buffer = nb; s.loop = true;
  g.gain.setValueAtTime(gain, t); if (fade) g.gain.exponentialRampToValueAtTime(0.001, t + dur); else g.gain.setValueAtTime(gain, t + dur - 0.01); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.005);
  s.connect(g); g.connect(speaker()); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  return s;
}
const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477] };

export const sound = {
  click: () => noise(0, 0.018, 0.5, true),
  // allumage : claquement du bouton, souffle du haut-parleur, montée de bips d'auto-test
  boot: () => { noise(0, 0.03, 0.8, true); tone(90, 0.02, 0.12, { type: 'square', gain: 0.25 }); noise(0.12, 0.5, 0.05, true);
    [[880, 0.55], [1175, 0.67], [1568, 0.79]].forEach(([f, t]) => tone(f, t, 0.1, { gain: 0.3 })); tone([1568, 1975], 0.93, 0.34, { gain: 0.2 }); },
  // prête : deux bips francs puis ouverture du squelch
  ready: () => { tone(1320, 0, 0.09, { gain: 0.32 }); tone(1980, 0.12, 0.2, { gain: 0.32 }); noise(0.4, 0.16, 0.28, true); },
  off: () => { tone(1568, 0, 0.1); tone(1175, 0.11, 0.1); tone(784, 0.22, 0.22); noise(0.48, 0.03, 0.7, true); },
  // autorisation de parler : trois bips très courts
  talk: () => { for (let i = 0; i < 3; i++) tone(1480, i * 0.07, 0.04, { gain: 0.34, type: 'triangle' }); },
  end: () => { tone(1480, 0, 0.05, { gain: 0.25 }); noise(0.05, 0.11, 0.3, true); },
  deny: () => tone([310, 330], 0, 0.42, { type: 'square', gain: 0.16 }),
  open: () => { noise(0, 0.17, 0.4); return 200; },
  wake: () => { tone(1000, 0, 0.5, { gain: 0.32 }); return 550; }, // réveille le VOX d'un talkie posé contre le téléphone
  close: () => noise(0, 0.13, 0.42, true),
  key: (k) => tone(DTMF[k] || 1000, 0, 0.09, { gain: 0.14 }),
  nav: () => tone(1050, 0, 0.035, { gain: 0.2 }),
  channel: () => { tone(1200, 0, 0.04, { gain: 0.25 }); noise(0.05, 0.07, 0.2, true); },
  volume: () => tone(900, 0, 0.06, { gain: 0.3 }),
  call: () => { for (let i = 0; i < 2; i++) { tone(1650, i * 0.26, 0.09, { gain: 0.3 }); tone(1250, i * 0.26 + 0.1, 0.09, { gain: 0.3 }); } },
  alarm: () => { for (let i = 0; i < 5; i++) { tone(1950, i * 0.4, 0.18, { type: 'square', gain: 0.2 }); tone(1450, i * 0.4 + 0.2, 0.18, { type: 'square', gain: 0.2 }); } },
  sos: () => { for (let i = 0; i < 4; i++) tone(700, i * 0.45, 0.4, { type: 'sawtooth', gain: 0.24, to: 1700 }); },
};
