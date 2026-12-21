// Liaison entre l'ordinateur (la console) et le téléphone (la radio portative).
// Les deux appareils rejoignent le même « salon » grâce à un code secret (QR code) et s'échangent de petits messages
// par la diffusion temps réel de Supabase (offre gratuite, rien n'est enregistré dans la base).
import { CLOUD } from './cloud-config.js';

export const newCode = () => { // 9 chiffres : lisible dans le QR code et tapable sur le clavier de la radio
  const a = new Uint32Array(9); crypto.getRandomValues(a);
  return [...a].map((n, i) => (i ? n % 10 : 1 + (n % 9))).join('');
};
export const validCode = (c) => /^[1-9]\d{8}$/.test(String(c || ''));
export const prettyCode = (c) => String(c).replace(/(\d{3})(?=\d)/g, '$1 ');

export class RadioLink {
  // role : 'pc' ou 'tel' — chacun ignore les messages de son propre rôle
  constructor({ role, code, onMessage, onState }) {
    Object.assign(this, { role, code, onMessage, onState, id: Math.random().toString(36).slice(2, 8), up: false, closed: false, retry: 1000, ref: 0 });
    this.topic = `realtime:u18radio-${code}`;
    this.open();
  }
  open() {
    if (this.closed) return;
    let ws;
    try { ws = new WebSocket(`${CLOUD.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${CLOUD.key}&vsn=1.0.0`); } catch { this.again(); return; }
    this.ws = ws;
    ws.onopen = () => this.raw('phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } });
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic !== this.topic) return;
      if (m.event === 'phx_reply' && !this.up) {
        if (m.payload?.status === 'ok') { this.up = true; this.retry = 1000; this.onState?.(true); } else ws.close();
      } else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
      else if (m.event === 'broadcast' && m.payload?.event === 'm') {
        const p = m.payload.payload;
        if (p && typeof p === 'object' && p.f !== this.role) this.onMessage?.(p);
      }
    };
    ws.onclose = () => { if (ws === this.ws) this.again(); };
    clearInterval(this.beat);
    this.beat = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++this.ref) })); }, 25000);
  }
  again() {
    clearInterval(this.beat);
    if (this.up) { this.up = false; this.onState?.(false); }
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(), this.retry);
    this.retry = Math.min(15000, this.retry * 1.7);
  }
  raw(event, payload) {
    if (this.ws?.readyState !== 1) return false;
    this.ws.send(JSON.stringify({ topic: this.topic, event, payload, ref: String(++this.ref), join_ref: '1' }));
    return true;
  }
  send(ty, data = {}) {
    if (!this.up) return false;
    return this.raw('broadcast', { type: 'broadcast', event: 'm', payload: { ...data, ty, f: this.role, src: this.id } });
  }
  wake() { // retour au premier plan : reconnexion tout de suite
    if (this.closed || this.up) return;
    if (this.ws?.readyState === 0) return;
    clearTimeout(this.timer); this.retry = 1000; this.open();
  }
  close() {
    this.closed = true; clearTimeout(this.timer); clearInterval(this.beat);
    try { this.ws?.close(); } catch {}
    this.up = false;
  }
}

// ---------- Voix envoyée au téléphone : 8 kHz, 8 bits « µ-law » (la qualité d'une vraie radio, très légère) ----------
export function muEncode(f32) {
  const out = new Uint8Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const x = Math.max(-1, Math.min(1, f32[i]));
    const y = Math.sign(x) * Math.log1p(255 * Math.abs(x)) / Math.log(256);
    out[i] = Math.round((y + 1) * 127.5);
  }
  return out;
}
export function muDecode(u8) {
  const out = new Float32Array(u8.length);
  for (let i = 0; i < u8.length; i++) { const y = u8[i] / 127.5 - 1; out[i] = Math.sign(y) * (Math.pow(256, Math.abs(y)) - 1) / 255; }
  return out;
}
export const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
export const fromB64 = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

// Morceaux synthétisés -> une seule piste 8 kHz (silences coupés, volume égalisé, petites pauses entre les morceaux)
export function mixTo8k(parts) {
  const chunks = []; let total = 0;
  const push = (a) => { chunks.push(a); total += a.length; };
  for (const { audio, sampleRate, pitch = 1, gap = 70 } of parts) {
    let a = 0, z = audio.length - 1;
    while (a < z && Math.abs(audio[a]) < 0.01) a++;
    while (z > a && Math.abs(audio[z]) < 0.01) z--;
    if (z <= a) continue;
    let peak = 0.05; for (let i = a; i <= z; i++) peak = Math.max(peak, Math.abs(audio[i]));
    const step = (sampleRate * pitch) / 8000, n = Math.floor((z - a) / step), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { // moyenne sur le pas : évite les sifflements du sous-échantillonnage
      const s = a + i * step, e = Math.min(z, s + step); let sum = 0, k = 0;
      for (let j = Math.floor(s); j < e; j++) { sum += audio[j]; k++; }
      out[i] = (sum / (k || 1)) * (0.9 / peak);
    }
    push(out); push(new Float32Array(Math.round(gap * 8)));
  }
  const all = new Float32Array(total); let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return all;
}
