// Côté ordinateur de la radio portative : ouvre la liaison, affiche le QR code, envoie les messages et la voix
// au téléphone, et transmet ce que l'opérateur dit au téléphone. Sans téléphone connecté, rien ne change dans le jeu.
import { bus, el, toast } from './util.js';
import { G } from './game.js';
import * as fleet from './fleet.js';
import { audioState } from './audio.js';
import { caserne } from './caserne.js';
import { neuralReady } from './neural.js';
import { RadioLink, newCode, validCode, prettyCode, muEncode, mixTo8k, toB64 } from './radiolink.js';
import { qrSvg } from './qr.js';
import { CHANNELS, members, channelTitle, tuned } from './channels.js';
import { operatorRadio, operatorSOS } from './radiotalk.js';
import { textOf, radioParts, voiceId, stopRadioVoice } from './radiovoice.js';
import { STATUS } from './data/stations.js';
import { getRegion } from './region.js';

const KEY = 'u3-radio-room';
export const phones = new Map(); // identifiant du téléphone -> { at, ch, tx }
export const host = { link: null, code: null, up: false };
export const radioUrl = (code) => new URL(`../app/radio/#${code}`, document.baseURI).href;

export function openRoom(code) {
  if (host.link) return host.code;
  host.code = validCode(code) ? code : newCode();
  try { sessionStorage.setItem(KEY, host.code); } catch {}
  host.link = new RadioLink({ role: 'pc', code: host.code, onMessage, onState: (up) => { host.up = up; if (up) sendState(true); refresh(); } });
  return host.code;
}
export function closeRoom() {
  host.link?.send('bye'); host.link?.close();
  Object.assign(host, { link: null, code: null, up: false });
  try { sessionStorage.removeItem(KEY); } catch {}
  phones.clear(); refresh();
}
// Après un rechargement de la page, la radio du téléphone se reconnecte toute seule
export function restoreRoom() { let c = null; try { c = sessionStorage.getItem(KEY); } catch {} if (validCode(c)) openRoom(c); }

function refresh() {
  const on = phones.size > 0;
  if (on !== !!audioState.radioOnPhone) {
    audioState.radioOnPhone = on;
    if (on) { stopRadioVoice(); toast('📻 Radio du téléphone connectée : la radio passe maintenant par le téléphone.', 'ok', 6000); }
    else toast('📻 Téléphone déconnecté : la radio revient sur l\'ordinateur.', 'warn', 5000);
  }
  bus.emit('radiolink', host);
}

// ---------- Messages reçus du téléphone ----------
let pinged = 0;
function onMessage(p) {
  const id = String(p.src || '').slice(0, 12); if (!id) return;
  if (p.ty === 'bye') { if (phones.delete(id)) refresh(); return; }
  const isNew = !phones.has(id);
  if (isNew && phones.size >= 8) return;
  const ph = phones.get(id) || {}; ph.at = Date.now();
  if (+p.ch >= 1 && +p.ch <= 8) ph.ch = Math.round(+p.ch);
  phones.set(id, ph);
  if (isNew || p.ty === 'hello') { refresh(); sendState(true); host.link.send('log', { to: id, list: G.radio.filter((m) => m.kind !== 'alerte').slice(-12).map((m) => pack(m)) }); }
  if (p.ty === 'ping' && Date.now() - pinged > 4000) { pinged = Date.now(); host.link.send('ping'); } // réponse directe : marche même si l'onglet du jeu est caché
  if (p.ty === 'chan') bus.emit('radiolink', host);
  else if (p.ty === 'ptt') { ph.tx = !!p.on; bus.emit('radiolink', host); }
  else if (p.ty === 'tx' && typeof p.text === 'string') { ph.tx = false; operatorRadio(p.text, ph.ch || 1, { src: id }); bus.emit('radiolink', host); }
  else if (p.ty === 'sos') operatorSOS(ph.ch || 1, id);
  else if (p.ty === 'rf') {
    const c = G.calls.find((x) => x.renforts.some((r) => r.id === p.id)); if (!c) return;
    fleet.answerRenfort(c, p.id, !!p.ok);
    const m = G.radio.find((x) => x.renfortId === p.id); if (m) fleet.ackRadio(m.id);
  } else if (p.ty === 'ack') fleet.ackRadio(String(p.id));
}
setInterval(() => {
  if (!host.link) return;
  let gone = false;
  for (const [id, ph] of phones) if (Date.now() - ph.at > 32000) { phones.delete(id); gone = true; }
  if (gone) refresh();
  if (phones.size) host.link.send('ping');
}, 10000);

// ---------- Messages envoyés au téléphone ----------
const pack = (m) => {
  const r = m.renfortId ? G.calls.find((c) => c.id === m.callId)?.renforts.find((x) => x.id === m.renfortId) : null;
  return { id: m.id, t: m.t, from: m.from, text: String(m.text).slice(0, 600), kind: m.kind, ch: m.ch, mine: !!m.mine, by: m.src || '', sos: !!m.sos, mute: !!m.mute, num: m.callNum, rf: r && !r.decision ? r.id : null };
};
bus.on('radio', (m) => {
  if (!phones.size || m.kind === 'alerte') return;
  const spoken = !m.mute, withVoice = spoken && !m.mine && m.kind !== 'cta' && neuralReady();
  const by = [...phones.values()].some((ph) => (ph.ch || 1) === 1 || ph.ch === m.ch) || m.kind === 'renfort' || m.sos;
  const wav = withVoice && by;
  host.link.send('msg', { ...pack(m), say: spoken ? textOf(m).slice(0, 900) : '', v: voiceId(m), a: wav ? 1 : 0 });
  if (wav) sendVoice(m);
});
async function sendVoice(m) {
  try {
    const parts = await radioParts(m);
    const b64 = toB64(muEncode(mixTo8k(parts))), size = 120000, n = Math.ceil(b64.length / size);
    for (let i = 0; i < n; i++) host.link?.send('aud', { id: m.id, i, n, d: b64.slice(i * size, (i + 1) * size) });
  } catch { host.link?.send('aud', { id: m.id, n: 0 }); } // le téléphone utilisera sa propre voix
}
bus.on('renfort:update', (c) => { if (phones.size) host.link.send('rfdone', { ids: c.renforts.filter((r) => r.decision).map((r) => r.id) }); });
// Alerte de caserne : gong et annonce des départs sur le téléphone (et plus sur l'ordinateur)
let alertN = 0;
bus.on('caserne', (a) => {
  if (!phones.size) return;
  const m = { id: `AL${Date.now().toString(36)}${++alertN}`, kind: 'alerte', from: a.stationName, station: a.station, speech: a.speech, t: a.t };
  const wav = caserne.enabled && neuralReady();
  host.link.send('alert', { id: m.id, motif: a.motif, lieu: a.lieu, units: a.units, station: a.stationName, renfort: !!a.renfort, num: a.callNum, say: caserne.enabled ? textOf(m) : '', v: voiceId(m), a: wav ? 1 : 0 });
  if (wav) sendVoice(m);
});

let last = '', timer = null;
function sendState(force = false) {
  if (!host.up || !phones.size) return;
  const st = { poste: G.poste, city: getRegion()?.city.nom || '', channels: CHANNELS.map(({ n, nom }) => { const l = members(n); return { n, nom, titre: channelTitle(n), c: l.length, l: l.slice(0, 14).map((v) => [v.id, STATUS[v.status]?.label || '']) }; }) };
  const s = JSON.stringify(st);
  if (!force && s === last) return;
  last = s; host.link.send('state', st);
}
const later = () => { if (!phones.size || timer) return; timer = setTimeout(() => { timer = null; sendState(); }, 1500); };
bus.on('vehicle:update', later); bus.on('call:closed', later);

// ---------- Fenêtre « Connecter un téléphone » ----------
export function phoneView(close) {
  openRoom();
  const box = el('div', {});
  const draw = () => {
    if (!host.code) return;
    const url = radioUrl(host.code), n = phones.size;
    const link = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Adresse de la radio' });
    box.replaceChildren(el('button', { class: 'btn ghost close', onclick: close }, '✕'),
      el('h2', {}, '📻 La radio sur votre téléphone'),
      el('div', { class: 'radio-pair' },
        el('div', { class: 'qr', html: qrSvg(url) }),
        el('div', {},
          el('ol', {}, el('li', {}, 'Ouvrez l\'appareil photo du téléphone et visez ce QR code.'), el('li', {}, 'Touchez le lien qui s\'affiche : la radio s\'ouvre (rien à installer).'), el('li', {}, 'Maintenez le bouton d\'allumage de la radio.')),
          el('p', { class: 'pair-code' }, 'Code à taper sur la radio si besoin : ', el('b', {}, prettyCode(host.code))),
          el('p', { class: `pair-state ${n ? 'ok' : ''}` }, n ? `✔ ${n} radio${n > 1 ? 's' : ''} connectée${n > 1 ? 's' : ''} : la radio passe par le téléphone.` : host.up ? 'En attente du téléphone…' : 'Connexion à la liaison…'),
          el('div', { class: 'vb-row' }, link, el('button', { class: 'btn sm', onclick: () => navigator.clipboard?.writeText(url).then(() => toast('Lien copié.', 'ok'), () => link.select()) }, 'Copier le lien')))),
      el('p', { class: 'muted small' }, 'Le code est secret : ne donnez ce QR code qu\'aux personnes qui jouent avec vous (plusieurs radios peuvent se connecter). Il faut Internet sur les deux appareils. Tant qu\'une radio est connectée, les messages ne sortent plus de l\'ordinateur.'),
      el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, el('button', { class: 'btn', onclick: () => { closeRoom(); close(); } }, 'Déconnecter la radio'), el('button', { class: 'btn primary', onclick: close }, 'Fermer')));
  };
  const off = bus.on('radiolink', () => { if (!box.isConnected) { off(); return; } draw(); });
  draw();
  return box;
}
export { tuned };
