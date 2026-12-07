// Sons synthétisés localement (Web Audio) : sonnerie française, bips radio, alertes. Aucun fichier externe.
let ctx;
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());
export const audioState = { volume: 0.5, muted: false };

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

// Sonnerie : 440 Hz modulée, 1,5 s de sonnerie / 3,5 s de silence (cadence française)
let ringTimer = null;
export function startRing() {
  if (ringTimer) return;
  const ring = () => { for (let i = 0; i < 30; i++) tone([440, 480], 0.045, { type: 'square', gain: 0.05, at: i * 0.05 }); };
  try { ac().resume(); } catch {}
  ring();
  ringTimer = setInterval(ring, 3000);
}
export function stopRing() { clearInterval(ringTimer); ringTimer = null; }

export const beep = {
  radio: () => { tone(1750, 0.12, { gain: 0.06 }); tone(1350, 0.1, { gain: 0.05, at: 0.13 }); },
  pickup: () => tone(880, 0.08, { gain: 0.06 }),
  hangup: () => { tone(480, 0.15, { gain: 0.06 }); tone(480, 0.15, { gain: 0.06, at: 0.3 }); },
  alert: () => { tone(960, 0.15, { type: 'triangle', gain: 0.08 }); tone(760, 0.15, { type: 'triangle', gain: 0.08, at: 0.18 }); },
  ok: () => { tone(660, 0.08, { gain: 0.06 }); tone(990, 0.12, { gain: 0.06, at: 0.09 }); },
  engage: () => { for (let i = 0; i < 3; i++) tone(1200, 0.07, { type: 'square', gain: 0.04, at: i * 0.12 }); },
};
export const unlockAudio = () => { try { ac().resume(); } catch {} };
