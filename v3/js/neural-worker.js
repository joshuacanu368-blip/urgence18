// Travailleur de synthèse vocale neuronale (Piper, 100 % local dans le navigateur).
// Tourne à part pour ne jamais bloquer l'interface. Reçoit du texte, renvoie un son (Float32Array).
//   - phonémisation : espeak-ng compilé en WebAssembly (piper_phonemize)
//   - voix : modèles Piper (ONNX) exécutés par onnxruntime-web
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
import { createPiperPhonemize } from '../vendor/piper/piper_phonemize.mjs';

const VOICES_CACHE = 'voix-u18';
const vendor = (p) => new URL(`../vendor/${p}`, self.location.href).href;

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = vendor('ort/');

async function bytes(url) {
  const c = await caches.open(VOICES_CACHE);
  let r = await c.match(url);
  if (!r) { r = await fetch(url); if (!r.ok) throw new Error(`${url} : ${r.status}`); await c.put(url, r.clone()); }
  return r.arrayBuffer();
}

// ---------- Phonémisation ----------
let phonData = null, phonWasm = null;
// Une seule instance réutilisée (bien plus rapide) ; si ce n'est pas possible, une instance par phrase.
let phon = null, onLine = null, reuseOk = true;
function newPhon(noInitialRun) {
  return createPiperPhonemize({
    noInitialRun, wasmBinary: phonWasm, getPreloadedPackage: () => phonData, locateFile: (f) => vendor(`piper/${f}`),
    print: (l) => onLine?.(l), printErr: () => {},
  });
}
async function phonemize(text, voice) {
  phonData ||= await bytes(vendor('piper/piper_phonemize.data'));
  phonWasm ||= await bytes(vendor('piper/piper_phonemize.wasm'));
  if (reuseOk) {
    try {
      phon ||= newPhon(true);
      const m = await phon;
      const ids = await new Promise((resolve, reject) => {
        onLine = (l) => { onLine = null; try { resolve(JSON.parse(l)); } catch (e) { reject(e); } };
        try { m.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']); } catch (e) { if (onLine) { onLine = null; reject(e); } }
        if (onLine) { onLine = null; reject(new Error('pas de sortie')); }
      });
      return ids;
    } catch { reuseOk = false; phon = null; }
  }
  return phonemizeFresh(text, voice);
}
function phonemizeFresh(text, voice) {
  return new Promise((resolve, reject) => {
    let done = false;
    createPiperPhonemize({
      wasmBinary: phonWasm,
      getPreloadedPackage: () => phonData,
      locateFile: (f) => vendor(`piper/${f}`),
      print: (l) => { if (!done) { done = true; try { resolve(JSON.parse(l)); } catch (e) { reject(e); } } },
      printErr: (l) => { if (!done && /error/i.test(l)) { done = true; reject(new Error(l)); } },
    }).then((m) => m.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']))
      .catch((e) => { if (!done) { done = true; reject(e); } });
  });
}

// ---------- Modèles ----------
const sessions = {};
async function session(model) {
  if (!sessions[model.url]) {
    sessions[model.url] = (async () => {
      const cfg = JSON.parse(new TextDecoder().decode(await bytes(model.url + '.json')));
      const s = await ort.InferenceSession.create(await bytes(model.url), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return { s, cfg };
    })();
    sessions[model.url].catch(() => delete sessions[model.url]);
  }
  return sessions[model.url];
}

// Numéros des sons pour CE modèle : les voix « low » ont un alphabet plus petit (130 sons) que les voix « medium » (256).
// On utilise donc la table du modèle ; un son qu'il ne connaît pas est ignoré au lieu de faire planter la synthèse.
function idsFor(ph, cfg, force = false) {
  const map = cfg.phoneme_id_map, max = cfg.num_symbols || 256;
  if (!force && ph.phoneme_ids.every((i) => i < max)) return ph.phoneme_ids; // cas normal : rien à changer
  if (map && Array.isArray(ph.phonemes)) {
    const id = (p) => map[p]?.[0];
    const pad = id('_') ?? 0, out = [];
    const sentences = Array.isArray(ph.phonemes[0]) ? ph.phonemes : [ph.phonemes];
    for (const s of sentences) {
      out.push(id('^') ?? 1, pad);
      for (const p of s) { const i = id(p); if (i !== undefined && i < max) out.push(i, pad); }
      out.push(id('$') ?? 2);
    }
    return out;
  }
  return ph.phoneme_ids.filter((i) => i < max);
}

async function synth({ model, speaker = 0, text, lengthScale = 1, noiseScale, noiseW }) {
  const { s, cfg } = await session(model);
  const ph = await phonemize(text, cfg.espeak.voice);
  const ids = idsFor(ph, cfg);
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noiseScale ?? cfg.inference.noise_scale, lengthScale * (cfg.inference.length_scale || 1), noiseW ?? cfg.inference.noise_w]), [3]),
  };
  if (Object.keys(cfg.speaker_id_map || {}).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker)]), [1]);
  const out = await s.run(feeds);
  return { audio: out.output.data, sampleRate: cfg.audio.sample_rate, nIds: ids.length };
}

// File d'attente : une synthèse à la fois, dans l'ordre
let queue = Promise.resolve();
self.onmessage = (e) => {
  const { id, type, payload } = e.data;
  queue = queue.then(async () => {
    try {
      if (type === 'warm') { await session(payload.model); await phonemize('Bonjour.', 'fr'); self.postMessage({ id, ok: true }); return; }
      if (type === 'phon') { const ph = await phonemize(payload.text, 'fr'); self.postMessage({ id, ok: true, phonemes: ph.phonemes }); return; } // contrôle de prononciation
      if (type === 'synth') {
        const t0 = performance.now();
        const r = await synth(payload);
        const audio = new Float32Array(r.audio);
        self.postMessage({ id, ok: true, audio, sampleRate: r.sampleRate, ms: performance.now() - t0, reuse: reuseOk, nIds: r.nIds }, [audio.buffer]);
      }
    } catch (err) { self.postMessage({ id, ok: false, error: String(err?.message || err) }); }
  });
};
