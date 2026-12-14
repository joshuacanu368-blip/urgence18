// Voix : reconnaissance vocale (micro -> texte) et synthèse vocale (texte -> voix de l'appelant).
// - Reconnaissance : API Web Speech du navigateur (Edge / Chrome, gratuite). Repli : clavier.
// - Synthèse : Piper local si configuré, sinon voix françaises installées dans Windows (hors ligne).
import { aiState } from './ai.js';
import { bus } from './util.js';
import { vocalSound } from './audio.js';
import { bestAlternative, correctTranscript } from './sttfix.js';
import { neuralReady, synthSegment, playSegment, stopNeural, neural } from './neural.js';

export const voiceState = { sttSupported: false, listening: false, handsFree: false, ttsEnabled: true, speaking: false, voices: [] };

// ---------------- Synthèse ----------------
// Objectif : des appelants qui sonnent humains.
// - une voix DIFFÉRENTE à chaque appel (en priorité les voix « naturelles » de l'appareil),
//   avec un timbre (hauteur) et un débit propres à chaque appelant ;
// - le texte est dit phrase par phrase avec une intonation qui suit l'émotion
//   (panique, agacement, soulagement, hésitation, question…) et de vraies pauses ;
// - des bruits humains synthétisés s'intercalent : [soupir], [inspire], [souffle], [respire], [sanglot], [tss], [toux].
function loadVoices() {
  voiceState.voices = (window.speechSynthesis?.getVoices() || []).filter((v) => /^fr/i.test(v.lang));
}
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

const FEMALE = /(hortense|julie|denise|eloise|vivienne|amelie|brigitte|celeste|coralie|jacqueline|josephine|yvette|sylvie|ariane|charline|audrey|marie|aurelie|virginie|amandine|chantal|caroline|\bfemale\b|femme|google français)/i;
const MALE = /(paul|henri|claude|alain|jerome|maurice|remy|rémy|yves|gerard|gérard|fabrice|\bjean\b|thierry|antoine|nicolas|daniel|thomas|lucien|guillaume|\bmale\b|homme)/i;
const NATURAL = /natural|neural|online|premium|enhanced|google|siri/i;

export const genderOfVoice = (v) => (FEMALE.test(v.name) ? 'f' : MALE.test(v.name) ? 'm' : '?');
function quality(v) {
  let s = NATURAL.test(v.name) ? 3 : 0;
  if (/fr[-_]FR/i.test(v.lang)) s += 2; else if (/fr[-_](BE|CH)/i.test(v.lang)) s += 1; else s -= 1; // accent québécois en dernier recours
  return s;
}

// Attribue à l'appelant une voix pour toute la durée de l'appel, en évitant celles des appels précédents.
const recentVoices = [];
export function assignVoice(caller) {
  if (caller.voiceName) return caller.voiceName;
  const vs = voiceState.voices;
  if (!vs.length) return null; // voix pas encore chargées : on réessaiera à la prochaine réplique
  // voix du bon sexe + voix au nom codé (téléphones Android : « fr-fr-x-frc-network »…), plus de variété
  let pool = vs.filter((v) => [caller.gender, '?'].includes(genderOfVoice(v)));
  if (!pool.length) pool = vs; // aucune : on prend tout et on compense par la hauteur
  pool = [...pool].sort((a, b) => quality(b) - quality(a));
  const top = pool.filter((v) => quality(v) >= quality(pool[0]) - 1);
  const cand = top.length >= 2 ? top : pool;
  const fresh = cand.filter((v) => !recentVoices.includes(v.name));
  const v = (fresh.length ? fresh : cand)[Math.floor(Math.random() * (fresh.length || cand.length))];
  recentVoices.unshift(v.name);
  recentVoices.length = Math.min(recentVoices.length, Math.max(1, cand.length - 1));
  caller.voiceName = v.name;
  const vg = genderOfVoice(v);
  caller.pitchShift = vg === caller.gender ? 0 : vg === '?' ? (caller.gender === 'm' ? -0.12 : 0.06) : (caller.gender === 'm' ? -0.3 : 0.2);
  return v.name;
}
const voiceFor = (caller) => { assignVoice(caller); return voiceState.voices.find((v) => v.name === caller.voiceName) || null; };

// Découpe "[inspire] Allô ? Euh… il est… [soupir] je vous l'ai dit !" en sons, morceaux de phrase et pauses
const MARK = /\[(soupir|inspire|souffle|respire|sanglot|tss|toux)\]/g;
export const stripMarks = (t) => String(t).replace(MARK, ' ').replace(/\s+/g, ' ').trim();
export function parseVocal(text) {
  const out = [];
  for (const piece of String(text).split(/(\[(?:soupir|inspire|souffle|respire|sanglot|tss|toux)\])/)) {
    const m = piece.match(/^\[(\w+)\]$/);
    if (m) { out.push({ kind: 'sound', name: m[1] }); continue; }
    // phrases : on coupe après . ! ? et après les points de suspension (vraie pause d'hésitation)
    const segs = piece.replace(/[«»]/g, '').match(/[^.!?…]+(?:[.!?…]+|$)/g) || [];
    // bégaiement / mot isolé « Je… je suis » : on le garde collé à la suite (hésitation rapide, pas de coupure)
    for (let i = 0; i < segs.length - 1; i++) {
      if (/…$/.test(segs[i].trim()) && segs[i].trim().split(/\s+/).length <= 2) { segs[i + 1] = segs[i].trim().replace(/…+$/, ',') + ' ' + segs[i + 1].trim(); segs[i] = ''; }
    }
    for (let s of segs) {
      s = s.trim();
      if (!s || /^[.!?…,\s]+$/.test(s)) continue;
      const end = (s.match(/[.!?…]+$/) || [''])[0];
      out.push({ kind: 'say', text: s.replace(/…+$/, ''), end });
    }
  }
  return out;
}

// Intonation d'un morceau de phrase selon l'émotion
function prosody(seg, caller, mood, stress) {
  let rate = caller.rate, pitch = caller.pitch + (caller.pitchShift || 0);
  if (stress > 80) { rate += 0.22; pitch += 0.12; } else if (stress > 65) { rate += 0.12; pitch += 0.07; } else if (stress > 50) { rate += 0.05; pitch += 0.03; } else if (stress < 25) rate -= 0.04;
  if (mood.annoyed) { rate -= 0.04; pitch -= 0.08; if (seg.end.includes('!')) { rate += 0.08; pitch += 0.05; } }
  if (mood.relieved) { rate -= 0.06; pitch -= 0.03; }
  if (mood.whisper) { rate -= 0.1; pitch -= 0.06; } // caché : voix basse, posée
  if (seg.end.includes('?')) pitch += 0.07;
  if (seg.end.includes('!')) { pitch += 0.05; rate += 0.04; }
  if (seg.end.includes('…') || /^(euh|hum|je…|attendez)/i.test(seg.text)) rate -= 0.12; // hésitation
  if (seg.text.length < 14) rate -= 0.05; // petits mots : moins mécanique
  rate += (Math.random() - 0.5) * 0.06; pitch += (Math.random() - 0.5) * 0.06; // jamais deux fois exactement pareil
  return { volume: mood.whisper ? 0.32 : 1, rate: Math.max(0.6, Math.min(1.75, rate)), pitch: Math.max(0.3, Math.min(caller.gender === 'm' ? 1.22 : 1.6, pitch)) };
}
function pauseAfter(seg, stress) {
  const k = stress > 75 ? 0.5 : 1;
  if (seg.end.includes('…')) return (300 + Math.random() * 450) * k;
  if (/[.!?]/.test(seg.end)) return (90 + Math.random() * 200) * k;
  return 0;
}

let currentAudio = null;
let speakToken = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function stopSpeaking() {
  speakToken++;
  try { speechSynthesis.cancel(); } catch {}
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  stopNeural();
  voiceState.speaking = false;
  bus.emit('tts:end');
}

function sayChunk(text, voice, { rate, pitch, volume = 1 }) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || 'fr-FR';
    if (voice) u.voice = voice;
    u.rate = rate; u.pitch = pitch; u.volume = volume;
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    u.onend = u.onerror = fin;
    // garde-fou : certains navigateurs n'envoient pas toujours « fin de phrase »
    setTimeout(fin, 1500 + text.length * 95 / rate);
    speechSynthesis.speak(u);
  });
}

// Voix neuronale : toutes les phrases sont préparées d'un coup (la suivante se calcule pendant qu'on écoute la précédente)
async function speakNeural(parts, caller, stress, mood, alive) {
  // la 1re phrase longue est coupée à la 1re virgule : le début se calcule plus vite, l'appelant répond sans blanc
  const first = parts.findIndex((p) => p.kind === 'say');
  if (first >= 0) {
    const p = parts[first];
    const m = p.text.match(/^(.{12,60}?,)\s+(.{8,})$/);
    if (m) parts = [...parts.slice(0, first), { kind: 'say', text: m[1], end: ',' }, { kind: 'say', text: m[2], end: p.end }, ...parts.slice(first + 1)];
  }
  const jobs = parts.map((p) => (p.kind === 'say' ? synthSegment(p, caller, stress, { ...mood, sob: parts.some((x) => x.name === 'sanglot') }) : null));
  jobs.forEach((j) => j?.catch(() => {}));
  let played = 0;
  for (let i = 0; i < parts.length; i++) {
    if (!alive()) return;
    const p = parts[i];
    if (p.kind === 'sound') { if (!mood.whisper) await wait(vocalSound(p.name, caller.gender, stress > 75 ? 1.2 : 1) + 40); continue; }
    let r;
    try { r = await jobs[i]; } catch (e) { if (!played) throw e; continue; }
    if (!alive()) return;
    await playSegment(r, p, mood);
    played++;
    if (!alive()) return;
    const pause = p.end === ',' ? 60 : pauseAfter(p, stress);
    if (pause) await wait(pause * 0.8);
  }
}

// mood : { annoyed, relieved } — stress : 0..100
export async function speak(text, caller, stress = 50, mood = {}) {
  if (!voiceState.ttsEnabled || !text) return;
  stopSpeaking();
  const token = ++speakToken;
  voiceState.speaking = true;
  bus.emit('tts:start');
  const clean = stripMarks(text);
  noteSpoken(clean, Math.min(20000, clean.length * 75 / (caller.rate || 1) + 2500));
  const parts = parseVocal(text);
  const alive = () => token === speakToken;
  const finish = () => { if (alive()) { voiceState.speaking = false; bus.emit('tts:end'); } };

  // 1) Piper (local, voix neuronale) si configuré sur le PC
  if (aiState.piper) {
    try {
      const r = await fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean.replace(/…/g, ', '), voice: caller.gender === 'f' ? 'femme' : 'homme' }) });
      if (r.ok && alive()) {
        if (parts[0]?.kind === 'sound') await wait(vocalSound(parts[0].name, caller.gender));
        const url = URL.createObjectURL(await r.blob());
        currentAudio = new Audio(url);
        currentAudio.playbackRate = Math.min(1.4, caller.rate + (stress > 70 ? 0.1 : 0));
        currentAudio.onended = () => { URL.revokeObjectURL(url); finish(); };
        await currentAudio.play();
        return;
      }
    } catch {}
  }
  // 2) Voix neuronales téléchargées (les plus humaines)
  if (neuralReady()) {
    try { await speakNeural(parts, caller, stress, mood, alive); finish(); return; }
    catch (e) { console.warn('Voix neuronale indisponible, voix de l\'appareil utilisée :', e); if (/wasm|worker|memory|Aborted/i.test(String(e))) neural.failed = true; }
    if (!alive()) return;
  }
  // 3) Voix de l'appareil (Windows, Android, iPhone…) via le navigateur, phrase par phrase
  if (!('speechSynthesis' in window)) { finish(); return; }
  const voice = voiceFor(caller);
  for (const p of parts) {
    if (!alive()) return;
    if (p.kind === 'sound') { await wait(vocalSound(p.name, caller.gender, stress > 75 ? 1.2 : 1) + 60); continue; }
    await sayChunk(p.text, voice, prosody(p, caller, mood, stress));
    if (!alive()) return;
    const pause = pauseAfter(p, stress);
    if (pause) await wait(pause);
  }
  finish();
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
  rec.maxAlternatives = 5; // plusieurs transcriptions possibles : on garde la plus plausible (sttfix.js)
  rec.onstart = () => { voiceState.listening = true; restartDelay = 300; bus.emit('stt:state', true); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const txt = r[0].transcript.trim();
      if (r.isFinal) {
        if (txt && !isEcho(txt)) bus.emit('stt:final', bestAlternative([...r]) || txt);
      } else interim += correctTranscript(r[0].transcript) + ' ';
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
