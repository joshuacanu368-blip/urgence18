// Voix neuronales (Piper) : de vraies voix humaines enregistrées, synthétisées dans le navigateur,
// gratuites et hors ligne une fois téléchargées. Les fichiers restent sur l'appareil (cache « voix-u18 »).
//
// Réalisme ajouté par-dessus la voix :
//  - une voix différente à chaque appel (des dizaines de locuteurs, hommes et femmes) ;
//  - son « téléphone » (bande 300–3400 Hz, compression, léger souffle de ligne) ;
//  - intonation : montée sur les questions, descente en fin de phrase, débit et timbre selon le stress ;
//  - voix tremblante quand l'appelant panique ou sanglote ;
//  - vrai chuchotement (la voix est transformée en souffle) quand l'appelant est caché.
import { bus } from './util.js';
import { audioState } from './audio.js';

export const VOICES_CACHE = 'voix-u18';
const HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/fr/fr_FR/';
const abs = (p) => new URL(p, location.href).href;

// Modèles retenus après essais (le modèle « mls » à 125 voix a été écarté : il étire et bafouille les phrases courtes).
export const MODELS = {
  upmc: { url: HF + 'upmc/medium/fr_FR-upmc-medium.onnx', mb: 73, label: 'Une voix d\'homme et une voix de femme' },
  siwis: { url: HF + 'siwis/medium/fr_FR-siwis-medium.onnx', mb: 60, label: 'Voix féminine très naturelle' },
  tom: { url: HF + 'tom/medium/fr_FR-tom-medium.onnx', mb: 61, label: 'Voix masculine très naturelle' },
  gilles: { url: HF + 'gilles/low/fr_FR-gilles-low.onnx', mb: 60, label: 'Voix masculine (Gilles)' },
  mls1840: { url: HF + 'mls_1840/low/fr_FR-mls_1840-low.onnx', mb: 60, label: 'Voix supplémentaire (MLS 1840)' },
};
const ENGINE = ['vendor/ort/ort.wasm.min.mjs', 'vendor/ort/ort-wasm-simd.wasm', 'vendor/piper/piper_phonemize.mjs', 'vendor/piper/piper_phonemize.wasm', 'vendor/piper/piper_phonemize.data'];
const ENGINE_MB = 29;
const mbOf = (models) => ENGINE_MB + models.reduce((s, m) => s + MODELS[m].mb, 0);
const pack = (models, label, voices, desc) => ({ models, label, voices, desc, mb: mbOf(models) });
export const PACKS = {
  essentiel: pack(['upmc'], 'Pack essentiel', 2, 'Une voix d\'homme et une voix de femme.'),
  complet: pack(['upmc', 'siwis', 'tom'], 'Pack complet', 4, 'Ajoute deux voix très naturelles.'),
  hommes: pack(['upmc', 'tom', 'gilles'], 'Pack voix d\'hommes', 4, 'Plus de voix masculines différentes.'),
  extra: pack(['gilles', 'mls1840'], 'Pack voix en plus', 2, 'Deux voix de plus, à ajouter à un autre pack.'),
  tout: pack(['upmc', 'siwis', 'tom', 'gilles', 'mls1840'], 'Pack intégral', 6, 'Toutes les voix : un maximum de personnes différentes au téléphone et à la radio.'),
};
export const installedVoices = () => CATALOG.filter((v) => neural.installed[v.model]).length;

// Catalogue des voix : modèle, numéro de locuteur, genre, hauteur moyenne (Hz), correction de débit.
// Chaque appelant reçoit en plus son propre timbre (hauteur ±7 %) et son propre débit : on n'entend jamais deux fois exactement la même personne.
const CATALOG = [
  { model: 'siwis', speaker: 0, g: 'f', f0: 210, speed: 1 },
  { model: 'tom', speaker: 0, g: 'm', f0: 120, speed: 1 },
  { model: 'upmc', speaker: 0, g: 'f', f0: 205, speed: 1 },
  { model: 'upmc', speaker: 1, g: 'm', f0: 115, speed: 1 },
  // voix « low » ajoutées en v2.1 (mesurées : Gilles ~110 Hz ; MLS 1840 ~105 Hz, parle lentement d'origine → accélérée)
  { model: 'gilles', speaker: 0, g: 'm', f0: 110, speed: 0.88 },
  { model: 'mls1840', speaker: 0, g: 'm', f0: 105, speed: 0.66 },
];

// Voix d'un engin ou d'une caserne à la radio : toujours la même pour un même indicatif.
// Les voix les plus rapides à calculer passent en premier, pour que la radio réponde sans attendre.
const RADIO_ORDER = ['upmc', 'gilles', 'mls1840', 'tom', 'siwis'];
export function radioVoiceFor(key, gender) {
  let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const ok = (v) => neural.installed[v.model];
  const rank = (v) => RADIO_ORDER.indexOf(v.model);
  let pool = CATALOG.filter((v) => ok(v) && v.g === gender);
  if (!pool.length) pool = CATALOG.filter(ok);
  if (!pool.length) return null;
  pool.sort((a, b) => rank(a) - rank(b));
  return pool[h % pool.length];
}

export const neural = { supported: typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && 'caches' in self, installed: {}, engine: false, enabled: true, downloading: null, failed: false };
export const neuralReady = () => neural.supported && neural.enabled && !neural.failed && neural.engine && Object.values(neural.installed).some(Boolean);

export async function checkInstalled() {
  if (!neural.supported) return neural;
  try {
    const c = await caches.open(VOICES_CACHE);
    neural.engine = (await Promise.all(ENGINE.map((p) => c.match(abs(p))))).every(Boolean);
    for (const [k, m] of Object.entries(MODELS)) neural.installed[k] = !!(await c.match(m.url)) && !!(await c.match(m.url + '.json'));
    // libère la place des anciens modèles qui ne sont plus utilisés
    const keep = new Set(Object.values(MODELS).flatMap((m) => [m.url, m.url + '.json']));
    for (const req of await c.keys()) if (/\.onnx(\.json)?$/.test(req.url) && !keep.has(req.url)) await c.delete(req);
  } catch { neural.supported = false; }
  bus.emit('neural:state', neural);
  return neural;
}

// Téléchargement avec progression (une seule fois ; ensuite tout fonctionne hors ligne)
export async function download(packId, onProgress = () => {}) {
  if (neural.downloading) return false;
  const pack = PACKS[packId];
  const c = await caches.open(VOICES_CACHE);
  const files = [...ENGINE.map(abs), ...pack.models.flatMap((m) => [MODELS[m].url + '.json', MODELS[m].url])];
  const todo = [];
  for (const u of files) if (!(await c.match(u))) todo.push(u);
  const totalMb = pack.mb;
  let doneBytes = 0;
  neural.downloading = { packId, pct: 0 };
  try {
    for (const u of todo) {
      const r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) throw new Error(`Téléchargement impossible (${r.status})`);
      const reader = r.body.getReader();
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); doneBytes += value.length;
        neural.downloading.pct = Math.min(99, Math.round((doneBytes / (totalMb * 1048576)) * 100));
        onProgress(neural.downloading.pct, doneBytes);
        bus.emit('neural:progress', neural.downloading);
      }
      await c.put(u, new Response(new Blob(chunks), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
    }
    try { await navigator.storage?.persist?.(); } catch {}
    neural.downloading = null; neural.failed = false;
    await checkInstalled();
    onProgress(100, doneBytes);
    return true;
  } catch (e) {
    neural.downloading = null;
    bus.emit('neural:progress', null);
    throw e;
  }
}

export async function removeVoices() {
  await caches.delete(VOICES_CACHE);
  worker?.terminate(); worker = null;
  neural.installed = {}; neural.engine = false;
  bus.emit('neural:state', neural);
}

// ---------------- Travailleur ----------------
let worker = null;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./neural-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error)); } };
  worker.onerror = (e) => { neural.failed = true; for (const p of pending.values()) p.rej(new Error(e.message || 'worker')); pending.clear(); worker = null; };
  return worker;
}
let seq = 0;
function call(type, payload) {
  return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); getWorker().postMessage({ id, type, payload }); });
}
export function warmUp(caller) {
  if (!neuralReady()) return;
  const v = caller ? voiceFor(caller) : null;
  call('warm', { model: { url: MODELS[v?.model || Object.keys(neural.installed).find((k) => neural.installed[k])].url } }).catch(() => {});
}

// ---------------- Choix de la voix d'un appelant ----------------
const recent = [];
export function voiceFor(caller) {
  if (caller.neural && neural.installed[caller.neural.model]) return caller.neural;
  const g = caller.gender === 'f' ? 'f' : 'm';
  let pool = CATALOG.filter((v) => neural.installed[v.model] && v.g === g);
  if (!pool.length) pool = CATALOG.filter((v) => neural.installed[v.model]);
  const key = (v) => `${v.model}:${v.speaker}`;
  let fresh = pool.filter((v) => !recent.includes(key(v)));
  if (!fresh.length) fresh = pool;
  const v = fresh[Math.floor(Math.random() * fresh.length)];
  recent.push(key(v)); if (recent.length > Math.max(1, pool.length - 1)) recent.shift();
  // timbre et débit propres à chaque appelant ; plus grave pour une personne âgée, plus aigu pour un ado
  const age = caller.profile === 'ado' ? 0.05 : caller.profile === 'agee' ? -0.04 : 0;
  caller.neural = { ...v, pitch: 1 + (Math.random() - 0.5) * 0.14 + age, speed: v.speed * (0.92 + Math.random() * 0.16) };
  caller.neuralName = `Voix neuronale ${v.model.toUpperCase()} n° ${v.speaker}`;
  return caller.neural;
}

// ---------------- Lecture ----------------
let ctx = null, line = null, current = [];
function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // chaîne « téléphone » : coupe les graves et les aigus, présence dans les médiums, compression
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 310; hp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500; lp.Q.value = 0.8;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1900; pk.gain.value = 3; pk.Q.value = 1;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
    const out = ctx.createGain(); out.gain.value = 1;
    hp.connect(lp); lp.connect(pk); pk.connect(comp); comp.connect(out); out.connect(ctx.destination);
    line = { input: hp, out };
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function stopNeural() {
  for (const n of current) { try { n.stop(); } catch {} }
  current = [];
}

// ---------------- Son « radio » (talkie-walkie) ----------------
// Bande très étroite (400–2700 Hz), voix un peu saturée et compressée, souffle, et le « kshhh » d'ouverture / fermeture.
let radioIn = null, radioNodes = [];
function radioChain() {
  const c = ac();
  if (!radioIn) {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800; lp.Q.value = 0.8;
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2000; pk.gain.value = 3; pk.Q.value = 0.9;
    const sh = c.createWaveShaper(); const k = 1.2, curve = new Float32Array(2048); // saturation légère : son radio sans grésillement désagréable
    for (let i = 0; i < curve.length; i++) { const x = (i / (curve.length - 1)) * 2 - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
    sh.curve = curve; sh.oversample = '2x';
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.1;
    const out = c.createGain(); out.gain.value = 0.55;
    hp.connect(lp); lp.connect(pk); pk.connect(sh); sh.connect(comp); comp.connect(out); out.connect(c.destination);
    radioIn = hp;
  }
  return radioIn;
}
function radioNoise(dur, level, at = 0) {
  const c = ac();
  const len = Math.ceil(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * level * (0.7 + 0.3 * Math.sin(i / 900));
  const s = c.createBufferSource(); s.buffer = b; s.connect(radioChain()); s.start(c.currentTime + at);
  radioNodes.push(s); s.onended = () => { radioNodes = radioNodes.filter((n) => n !== s); };
  return dur * 1000;
}
const vol = () => (audioState.muted ? 0 : Math.min(1, 0.3 + (audioState.volume ?? 0.5)));
// « kshhh » quand l'alternat s'ouvre ou se ferme (renvoie sa durée en ms)
export function squelch(long = false) { return radioNoise(long ? 0.22 : 0.13, 0.5 * vol()); }
// Un seul message à la fois dans les haut-parleurs : la radio et l'alerte de caserne passent chacune leur tour
// (avant, l'annonce « Départ VTU 1 » pouvait être couverte par un message radio lu au même moment).
let airQ = Promise.resolve();
export function onAir(fn) {
  const run = () => Promise.race([Promise.resolve().then(fn), new Promise((r) => setTimeout(r, 60000))]);
  const p = airQ.then(run, run);
  airQ = p.catch(() => {});
  return p;
}export function stopRadio() { for (const n of radioNodes) { try { n.stop(); } catch {} } radioNodes = []; }
export function playRadio(r, seg) {
  return new Promise((resolve) => {
    const c = ac();
    let data = r.audio;
    let a = 0, z = data.length - 1;
    while (a < z && Math.abs(data[a]) < 0.01) a++;
    while (z > a && Math.abs(data[z]) < 0.01) z--;
    data = data.subarray(Math.max(0, a - 200), Math.min(data.length, z + 1200));
    if (!data.length) { resolve(); return; }
    let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    const buf = c.createBuffer(1, data.length, r.sampleRate); buf.copyToChannel(data, 0);
    const src = c.createBufferSource(); src.buffer = buf;
    const p = r.p; src.playbackRate.value = p.pitch;
    const dur = data.length / r.sampleRate / p.pitch;
    const g = c.createGain(); g.gain.value = (0.75 / Math.max(0.05, peak)) * vol();
    src.connect(g); g.connect(radioChain());
    radioNoise(dur + 0.05, 0.018 * vol()); // léger souffle de fond pendant qu'il parle (la voix reste bien claire)
    radioNodes.push(src);
    src.onended = () => { radioNodes = radioNodes.filter((n) => n !== src); resolve(); };
    src.start();
  });
}

// ---------------- Haut-parleur de caserne ----------------
// Voix claire (pas de son radio), sonorisation un peu métallique et écho de la remise des engins.
let hallIn = null;
function hallChain() {
  const c = ac();
  if (!hallIn) {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2400; pk.gain.value = 4; pk.Q.value = 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -22; comp.ratio.value = 4;
    // écho de la remise : réponse impulsionnelle fabriquée (bruit qui décroît en 1,3 s)
    const len = Math.round(c.sampleRate * 1.3), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < c.sampleRate * 0.02 ? 0.2 : 1); }
    const verb = c.createConvolver(); verb.buffer = ir;
    const dry = c.createGain(); dry.gain.value = 0.8; const wet = c.createGain(); wet.gain.value = 0.32;
    hp.connect(lp); lp.connect(pk); pk.connect(comp);
    comp.connect(dry); comp.connect(verb); verb.connect(wet);
    dry.connect(c.destination); wet.connect(c.destination);
    hallIn = hp;
  }
  return hallIn;
}
export function playHall(r) {
  return new Promise((resolve) => {
    const c = ac();
    let data = r.audio, a = 0, z = data.length - 1;
    while (a < z && Math.abs(data[a]) < 0.01) a++;
    while (z > a && Math.abs(data[z]) < 0.01) z--;
    data = data.subarray(Math.max(0, a - 200), Math.min(data.length, z + 1500));
    if (!data.length) { resolve(); return; }
    let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    const buf = c.createBuffer(1, data.length, r.sampleRate); buf.copyToChannel(data, 0);
    const src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = r.p.pitch;
    const g = c.createGain(); g.gain.value = (0.7 / Math.max(0.05, peak)) * vol();
    src.connect(g); g.connect(hallChain());
    radioNodes.push(src);
    src.onended = () => { radioNodes = radioNodes.filter((n) => n !== src); resolve(); };
    src.start();
  });
}

// souffle de ligne téléphonique, très discret, pendant que l'appelant parle
function lineHiss(dur) {
  const c = ac();
  const len = Math.ceil(c.sampleRate * (dur + 0.3));
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.006;
  const s = c.createBufferSource(); s.buffer = b; s.connect(line.input); s.start();
  current.push(s);
}

// Chuchotement : on garde l'enveloppe de la voix (les mots restent compréhensibles) mais on remplace
// la vibration des cordes vocales par du souffle (vocodeur à bruit, 18 bandes).
export function whisperize(x, sr) {
  const bands = 18, lo = 180, hi = Math.min(7000, sr / 2 - 200);
  const out = new Float32Array(x.length);
  const noise = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) noise[i] = Math.random() * 2 - 1;
  const envA = Math.exp(-1 / (0.012 * sr));
  for (let b = 0; b < bands; b++) {
    const f0 = lo * Math.pow(hi / lo, (b + 0.5) / bands);
    const w0 = (2 * Math.PI * f0) / sr, Q = 5, al = Math.sin(w0) / (2 * Q), cs = Math.cos(w0);
    const a0 = 1 + al, b0 = al / a0, b2 = -al / a0, a1 = (-2 * cs) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, n1 = 0, n2 = 0, m1 = 0, m2 = 0, env = 0;
    const tilt = Math.pow(f0 / 1000, 0.45); // le chuchotement est riche en aigus
    for (let i = 0; i < x.length; i++) {
      const y = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
      env = envA * env + (1 - envA) * Math.abs(y);
      const m = b0 * noise[i] + b2 * n2 - a1 * m1 - a2 * m2; n2 = n1; n1 = noise[i]; m2 = m1; m1 = m;
      out[i] += m * env * tilt;
    }
  }
  let px = 0, po = 0;
  for (let i = 0; i < x.length; i++) { px = Math.max(px, Math.abs(x[i])); po = Math.max(po, Math.abs(out[i])); }
  const k = po > 0 ? (px / po) * 0.7 : 0;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

// Paramètres d'un morceau de phrase selon la personne et son émotion
function params(seg, caller, stress, mood) {
  const v = voiceFor(caller);
  let ls = (0.9 / (caller.rate || 1)) * (v.speed || 1);
  if (stress > 80) ls *= 0.82; else if (stress > 65) ls *= 0.9; else if (stress < 25) ls *= 1.05;
  if (mood.relieved) ls *= 1.06;
  if (mood.annoyed) ls *= seg.end.includes('!') ? 0.94 : 1.03;
  if (mood.whisper) ls *= 1.08;
  if (caller.profile === 'confus' && (seg.end.includes('…') || /^(euh|hum|bah|ben)\b/i.test(seg.text))) ls *= 1.12;
  if (caller.profile === 'agee') ls *= 1.1;
  let pitch = v.pitch || 1;
  if (stress > 80) pitch *= 1.05; else if (stress > 65) pitch *= 1.025;
  if (mood.annoyed) pitch *= 0.985;
  if (mood.relieved) pitch *= 0.99;
  pitch = Math.max(0.88, Math.min(1.12, pitch));
  const hard = caller.profile === 'confus'; // seules les personnes qui ont du mal à parler hésitent
  return {
    lengthScale: Math.max(0.6, Math.min(1.5, ls * pitch)), // compensé : la hauteur change, pas le débit
    noiseScale: hard ? 0.62 : 0.38,
    noiseW: hard ? 0.75 : 0.3,
    pitch, tremble: hard && (stress > 82 || mood.sob),
  };
}

const prep = (t) => t.replace(/…/g, ',').replace(/[«»"]/g, '').replace(/\s+/g, ' ').replace(/^[,\s]+/, '').trim();

export function synthSegment(seg, caller, stress, mood) {
  const v = voiceFor(caller);
  const p = params(seg, caller, stress, mood);
  let text = prep(seg.text);
  if (!/[.!?,]$/.test(text)) text += seg.end.includes('?') ? ' ?' : seg.end.includes('!') ? ' !' : '.';
  return call('synth', { model: { url: MODELS[v.model].url }, speaker: v.speaker, text, lengthScale: p.lengthScale, noiseScale: p.noiseScale, noiseW: p.noiseW })
    .then((r) => ({ ...r, p }));
}

export function playSegment(r, seg, mood) {
  return new Promise((resolve) => {
    const c = ac();
    let data = r.audio;
    if (mood.whisper) data = whisperize(data, r.sampleRate);
    // coupe les silences de début et de fin (rythme plus naturel)
    let a = 0, z = data.length - 1;
    const th = 0.01;
    while (a < z && Math.abs(data[a]) < th) a++;
    while (z > a && Math.abs(data[z]) < th) z--;
    a = Math.max(0, a - Math.round(r.sampleRate * 0.02)); z = Math.min(data.length - 1, z + Math.round(r.sampleRate * 0.06));
    data = data.subarray(a, z + 1);
    if (!data.length) { resolve(); return; }
    let peak = 0; for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    const buf = c.createBuffer(1, data.length, r.sampleRate);
    buf.copyToChannel(data, 0);
    const src = c.createBufferSource(); src.buffer = buf;
    const p = r.p;
    const dur = data.length / r.sampleRate / p.pitch;
    const t0 = c.currentTime + 0.02;
    src.playbackRate.setValueAtTime(p.pitch, t0);
    // intonation de fin de phrase
    if (seg.end.includes('?')) { src.playbackRate.setValueAtTime(p.pitch, t0 + dur * 0.65); src.playbackRate.linearRampToValueAtTime(p.pitch * 1.07, t0 + dur); }
    else if (seg.end.includes('.')) { src.playbackRate.setValueAtTime(p.pitch, t0 + dur * 0.7); src.playbackRate.linearRampToValueAtTime(p.pitch * 0.97, t0 + dur); }
    // voix qui tremble (panique, sanglots)
    if (p.tremble) {
      const lfo = c.createOscillator(); lfo.frequency.value = 5.5 + Math.random() * 1.5;
      const depth = c.createGain(); depth.gain.value = p.pitch * 0.018;
      lfo.connect(depth); depth.connect(src.playbackRate); lfo.start(t0); lfo.stop(t0 + dur + 0.1);
    }
    const g = c.createGain();
    const vol = (audioState.muted ? 0 : 1) * Math.min(1, 0.35 + (audioState.volume ?? 0.5)) * (mood.whisper ? 0.55 : 1);
    g.gain.value = (0.8 / Math.max(0.05, peak)) * vol;
    src.connect(g); g.connect(line.input);
    src.onended = () => { current = current.filter((n) => n !== src); resolve(); };
    lineHiss(dur);
    current.push(src);
    src.start(t0);
  });
}

export async function testVoice(caller, text) {
  const { parseVocal } = await import('./voice.js');
  for (const seg of parseVocal(text)) if (seg.kind === 'say') await playSegment(await synthSegment(seg, caller, 60, {}), seg, {});
}
