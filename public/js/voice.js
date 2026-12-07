// Voix : reconnaissance vocale (micro -> texte) et synthèse vocale (texte -> voix de l'appelant).
// - Reconnaissance : API Web Speech du navigateur (Edge / Chrome, gratuite). Repli : clavier.
// - Synthèse : Piper local si configuré, sinon voix françaises installées dans Windows (hors ligne).
import { aiState } from './ai.js';
import { bus } from './util.js';

export const voiceState = { sttSupported: false, listening: false, handsFree: false, ttsEnabled: true, speaking: false, voices: [] };

// ---------------- Synthèse ----------------
function loadVoices() {
  voiceState.voices = (window.speechSynthesis?.getVoices() || []).filter((v) => /^fr/i.test(v.lang));
}
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

const FEMALE = /(hortense|julie|denise|eloise|vivienne|amelie|brigitte|celeste|coralie|jacqueline|josephine|yvette|female|femme|audrey|marie|aurelie|virginie|google français)/i;
const MALE = /(paul|henri|claude|alain|jerome|maurice|remy|yves|male|homme|thomas|antoine|nicolas|daniel)/i;

function chooseVoice(caller) {
  const vs = voiceState.voices;
  if (!vs.length) return null;
  const want = caller.gender === 'f' ? FEMALE : MALE;
  const matching = vs.filter((v) => want.test(v.name));
  const pool = matching.length ? matching : vs;
  // voix stable pour un même appelant
  const idx = Math.abs([...caller.prenom + caller.nom].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % pool.length;
  return pool[idx];
}

let currentAudio = null;
export function stopSpeaking() {
  try { speechSynthesis.cancel(); } catch {}
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  voiceState.speaking = false;
  bus.emit('tts:end');
}

export async function speak(text, caller, stress = 50) {
  if (!voiceState.ttsEnabled || !text) return;
  stopSpeaking();
  voiceState.speaking = true;
  bus.emit('tts:start');
  const clean = text.replace(/…/g, ', ').replace(/[«»]/g, '');
  noteSpoken(text, Math.min(15000, text.length * 70 / (caller.rate || 1)));
  // 1) Piper (local, voix neuronale) si configuré
  if (aiState.piper) {
    try {
      const r = await fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean, voice: caller.gender === 'f' ? 'femme' : 'homme' }) });
      if (r.ok) {
        const url = URL.createObjectURL(await r.blob());
        currentAudio = new Audio(url);
        currentAudio.playbackRate = Math.min(1.4, caller.rate + (stress > 70 ? 0.1 : 0));
        currentAudio.onended = () => { voiceState.speaking = false; URL.revokeObjectURL(url); bus.emit('tts:end'); };
        await currentAudio.play();
        return;
      }
    } catch {}
  }
  // 2) Voix du système (Windows) via le navigateur
  if (!('speechSynthesis' in window)) { voiceState.speaking = false; return; }
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'fr-FR';
  const v = chooseVoice(caller);
  if (v) u.voice = v;
  u.rate = Math.min(1.6, caller.rate + (stress > 75 ? 0.15 : stress > 55 ? 0.05 : 0));
  u.pitch = caller.pitch + (stress > 75 ? 0.1 : 0);
  u.volume = 1;
  u.onend = u.onerror = () => { voiceState.speaking = false; bus.emit('tts:end'); };
  speechSynthesis.speak(u);
}

// ---------------- Reconnaissance ----------------
// Micro PERMANENT par défaut : une fois activé, il écoute en continu (relance automatique).
// Un clic sur le bouton coupe le micro ; un nouveau clic le réactive.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
voiceState.sttSupported = !!SR;
voiceState.handsFree = true;   // écoute continue
voiceState.wanted = false;     // l'utilisateur veut-il le micro ouvert ?
let rec = null;
let restartDelay = 300;

// Anti-écho : le micro entend aussi la voix de l'appelant dans les haut-parleurs.
// On ignore ce qui ressemble trop à la phrase que l'appelant est en train de dire.
let lastTTS = { text: '', until: 0 };
const words = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
function isEcho(txt) {
  if (Date.now() > lastTTS.until) return false;
  const w = words(txt);
  if (!w.length) return true;
  const ref = new Set(words(lastTTS.text));
  return w.filter((x) => ref.has(x)).length / w.length >= 0.5;
}
bus.on('tts:start', () => {});
export function noteSpoken(text, ms) { lastTTS = { text, until: Date.now() + ms + 1500 }; }

export function startListening() {
  voiceState.wanted = true;
  if (!SR || voiceState.listening) return !!SR;
  rec = new SR();
  rec.lang = 'fr-FR';
  rec.interimResults = true;
  rec.continuous = voiceState.handsFree;
  rec.maxAlternatives = 1;
  rec.onstart = () => { voiceState.listening = true; restartDelay = 300; bus.emit('stt:state', true); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const txt = r[0].transcript.trim();
      if (r.isFinal) {
        if (txt && !isEcho(txt)) bus.emit('stt:final', txt);
      } else interim += r[0].transcript;
    }
    // l'opérateur coupe la parole à l'appelant (si ce n'est pas l'écho de sa voix)
    if (interim && voiceState.speaking && words(interim).length >= 2 && !isEcho(interim)) { stopSpeaking(); bus.emit('stt:bargein'); }
    if (!isEcho(interim)) bus.emit('stt:interim', interim);
  };
  rec.onerror = (e) => {
    if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) voiceState.wanted = false; // pas de boucle infinie
    if (e.error === 'network') restartDelay = Math.min(10000, restartDelay * 3);
    bus.emit('stt:error', e.error);
  };
  rec.onend = () => {
    voiceState.listening = false;
    rec = null;
    // écoute permanente : relance automatique tant que l'utilisateur n'a pas coupé le micro
    if (voiceState.wanted) setTimeout(() => { if (voiceState.wanted && !voiceState.listening) startListening(); }, restartDelay);
    else bus.emit('stt:state', false);
  };
  try { rec.start(); return true; } catch { return false; }
}

export function stopListening() {
  voiceState.wanted = false;
  try { rec?.abort(); } catch {}
  voiceState.listening = false;
  bus.emit('stt:state', false);
}

export function setHandsFree(on) {
  voiceState.handsFree = on;
  if (voiceState.wanted) { try { rec?.abort(); } catch {} } // relance avec le nouveau mode
}
