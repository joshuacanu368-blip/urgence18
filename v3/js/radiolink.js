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

// Trois façons de relier l'ordinateur et le téléphone :
//  - par Internet (Supabase), comme avant : « via » vide ;
//  - par le Wi-Fi, sans Internet : { w: '192.168.1.20' } = adresse du petit programme « radio sans internet » lancé sur l'ordinateur ;
//  - par Bluetooth : 'b' (seulement avec l'appli Android URGENCE 18 Radio).
export const LOCAL_PORT = 47180;
export const BT = { service: 'e5180001-7c2a-4f1b-9d3e-5a1b2c3d4e5f', rx: 'e5180002-7c2a-4f1b-9d3e-5a1b2c3d4e5f', tx: 'e5180003-7c2a-4f1b-9d3e-5a1b2c3d4e5f' };
// Dans le QR code : #123456789 (Internet), #123456789~w192.168.1.20 (Wi-Fi), #123456789~b (Bluetooth)
export const viaTag = (via) => (via === 'b' ? '~b' : via?.w ? `~w${via.w}` : '');
export function parseAddr(s) {
  const m = /^(\d{9})(?:~(b|w(\d{1,3}(?:\.\d{1,3}){3})))?$/.exec(String(s || '').replace(/[\s#]/g, ''));
  if (!m || !validCode(m[1])) return null;
  return { code: m[1], via: m[2] === 'b' ? 'b' : m[3] ? { w: m[3] } : null };
}
export const viaName = (via) => (via === 'b' ? 'Bluetooth' : via?.w ? 'Wi-Fi sans Internet' : 'Internet');
// Crée la bonne liaison selon le mode
export function makeLink(opts) {
  if (opts.via === 'b') return opts.role === 'pc' ? new BtPcHub(opts) : new BtPhoneLink(opts);
  return new RadioLink(opts);
}

export class RadioLink {
  // role : 'pc' ou 'tel' — chacun ignore les messages de son propre rôle
  constructor({ role, code, onMessage, onState, via = null }) {
    Object.assign(this, { role, code, onMessage, onState, via, id: Math.random().toString(36).slice(2, 8), up: false, closed: false, retry: 1000, ref: 0 });
    this.topic = `realtime:u18radio-${code}`;
    this.open();
  }
  open() {
    if (this.closed) return;
    let ws;
    const base = this.via?.w ? `ws://${this.role === 'pc' ? '127.0.0.1' : this.via.w}:${LOCAL_PORT}` : CLOUD.url.replace(/^http/, 'ws'); // Wi-Fi : le programme de l'ordinateur remplace Supabase
    try { ws = new WebSocket(`${base}/realtime/v1/websocket?apikey=${CLOUD.key}&vsn=1.0.0`); } catch { this.again(); return; }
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

// ---------- Bluetooth ----------
// Les messages (texte JSON) sont coupés en petits morceaux : 1er octet = 1 s'il en reste, 0 pour le dernier.
const enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, dec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
export function btChunks(text, size = 180) {
  const b = enc.encode(text), out = [];
  for (let i = 0; i < b.length || !out.length; i += size) { const part = b.subarray(i, i + size), c = new Uint8Array(part.length + 1); c[0] = i + size < b.length ? 1 : 0; c.set(part, 1); out.push(c); }
  return out;
}
export class BtJoin { // rassemble les morceaux reçus
  constructor(onText) { this.parts = []; this.onText = onText; }
  push(u8) {
    this.parts.push(u8.slice(1));
    if (u8[0] !== 0) return;
    const n = this.parts.reduce((a, p) => a + p.length, 0), all = new Uint8Array(n); let o = 0;
    for (const p of this.parts) { all.set(p, o); o += p.length; }
    this.parts = []; this.onText(dec.decode(all));
  }
}
const newId = () => Math.random().toString(36).slice(2, 8);
// Téléphone (appli Android) : il se montre en Bluetooth et attend que l'ordinateur se connecte
export class BtPhoneLink {
  constructor({ role, code, onMessage, onState, onError }) {
    Object.assign(this, { role, code, onMessage, onState, onError, id: newId(), up: false, closed: false });
    const A = globalThis.U18Android;
    if (!A?.btStart) return;
    globalThis.__u18bt = (kind, data) => {
      if (this.closed) return;
      if (kind === 'state') { const up = !!data; if (up !== this.up) { this.up = up; this.onState?.(up); } }
      else if (kind === 'msg') { let p; try { p = JSON.parse(data); } catch { return; } if (p && typeof p === 'object' && p.f !== this.role) this.onMessage?.(p); }
      else if (kind === 'err') this.onError?.(String(data || 'Bluetooth indisponible'));
    };
    A.btStart(String(code));
  }
  send(ty, data = {}) { if (!this.up) return false; globalThis.U18Android.btSend(JSON.stringify({ ...data, ty, f: this.role, src: this.id })); return true; }
  wake() {}
  close() { this.closed = true; this.up = false; try { globalThis.U18Android?.btStop(); } catch {} }
}
// Ordinateur (Chrome ou Edge) : se connecte à un ou plusieurs téléphones choisis dans la liste Bluetooth
export const btSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;
export class BtPcHub {
  constructor({ role, code, onMessage, onState }) { Object.assign(this, { role, code, onMessage, onState, id: newId(), up: false, closed: false, devs: new Map() }); }
  get count() { return [...this.devs.values()].filter((d) => d.rx).length; }
  async add() { // à appeler depuis un clic : Chrome affiche la liste des téléphones
    const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [BT.service] }] });
    await this.attach(device);
    return device.name || 'Téléphone';
  }
  async attach(device, tries = 0) {
    if (this.closed) return;
    let d = this.devs.get(device.id);
    if (!d) {
      d = { device, q: Promise.resolve(), join: new BtJoin((t) => { let p; try { p = JSON.parse(t); } catch { return; } if (p && p.f !== this.role) this.onMessage?.(p); }) };
      this.devs.set(device.id, d);
      device.addEventListener('gattserverdisconnected', () => {
        d.rx = null; this.state();
        if (!this.closed && this.devs.has(device.id)) setTimeout(() => this.attach(device).catch(() => {}), 1500); // reconnexion automatique
      });
    }
    try {
      const srv = await device.gatt.connect(), svc = await srv.getPrimaryService(BT.service);
      const tx = await svc.getCharacteristic(BT.tx), rx = await svc.getCharacteristic(BT.rx);
      d.join.parts = [];
      tx.addEventListener('characteristicvaluechanged', (e) => d.join.push(new Uint8Array(e.target.value.buffer, e.target.value.byteOffset, e.target.value.byteLength)));
      await tx.startNotifications();
      d.rx = rx; this.state();
    } catch (e) {
      d.rx = null;
      if (tries < 3 && !this.closed) { await new Promise((r) => setTimeout(r, 1200)); return this.attach(device, tries + 1); }
      throw e;
    }
  }
  state() { const up = this.count > 0; if (up !== this.up) { this.up = up; this.onState?.(up); } }
  send(ty, data = {}) {
    if (!this.up) return false;
    const chunks = btChunks(JSON.stringify({ ...data, ty, f: this.role, src: this.id }));
    for (const d of this.devs.values()) if (d.rx) d.q = d.q.then(async () => { for (const c of chunks) { if (!d.rx) return; await d.rx.writeValueWithResponse(c); } }).catch(() => {});
    return true;
  }
  wake() {}
  close() { this.closed = true; for (const d of this.devs.values()) try { d.device.gatt.disconnect(); } catch {} this.devs.clear(); this.up = false; }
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
