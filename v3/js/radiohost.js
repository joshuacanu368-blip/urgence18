// Côté ordinateur de la radio portative : ouvre la liaison, affiche le QR code, envoie les messages et la voix
// au téléphone, et transmet ce que l'opérateur dit au téléphone. Sans téléphone connecté, rien ne change dans le jeu.
import { bus, el, toast } from './util.js';
import { G } from './game.js';
import * as fleet from './fleet.js';
import { audioState } from './audio.js';
import { caserne } from './caserne.js';
import { neuralReady } from './neural.js';
import { makeLink, newCode, validCode, prettyCode, muEncode, mixTo8k, toB64, viaTag, viaName, LOCAL_PORT, btSupported } from './radiolink.js';
import { qrSvg } from './qr.js';
import { CHANNELS, members, channelTitle, tuned } from './channels.js';
import { operatorRadio, operatorSOS } from './radiotalk.js';
import { textOf, radioParts, voiceId, stopRadioVoice } from './radiovoice.js';
import { STATUS } from './data/stations.js';
import { getRegion } from './region.js';

const KEY = 'u3-radio-room';
export const phones = new Map(); // identifiant du téléphone -> { at, ch, tx }
export const host = { link: null, code: null, up: false, via: null, mode: 'net' };
export const radioUrl = (code, via = host.via) => new URL(`../app/radio/#${code}${viaTag(via)}`, document.baseURI).href;
export const APP_URL = () => new URL('../app/radio-android.html', document.baseURI).href; // page de l'appli Android
export const RELAY_URL = () => new URL('../app/Radio-sans-internet.cmd', document.baseURI).href; // programme pour le mode Wi-Fi

export function openRoom(code, via = null) {
  if (host.link) return host.code;
  host.code = validCode(code) ? code : newCode(); host.via = via;
  try { sessionStorage.setItem(KEY, JSON.stringify({ code: host.code, via })); } catch {}
  host.link = makeLink({ role: 'pc', code: host.code, via, onMessage, onState: (up) => { host.up = up; if (up) sendState(true); refresh(); } });
  return host.code;
}
export function closeRoom() {
  host.link?.send('bye'); host.link?.close();
  Object.assign(host, { link: null, code: null, up: false, via: null });
  try { sessionStorage.removeItem(KEY); } catch {}
  phones.clear(); refresh();
}
// Change de mode (Internet / Wi-Fi / Bluetooth) en gardant le même code
function switchRoom(via) {
  const code = host.code;
  if (host.link) { host.link.send('bye'); host.link.close(); host.link = null; host.up = false; phones.clear(); }
  openRoom(code, via); refresh();
}
// Après un rechargement de la page, la radio du téléphone se reconnecte toute seule (Bluetooth : il faudra recliquer)
export function restoreRoom() {
  let r = null; try { const t = sessionStorage.getItem(KEY); r = validCode(t) ? { code: t } : JSON.parse(t); } catch {}
  if (validCode(r?.code)) { openRoom(r.code, r.via === 'b' ? null : r.via || null); if (r.via === 'b') host.mode = 'bt'; }
}
// Mode Wi-Fi : le petit programme tourne-t-il sur cet ordinateur ? Il donne aussi son adresse sur le réseau.
export async function relayInfo() {
  try {
    const r = await fetch(`http://127.0.0.1:${LOCAL_PORT}/ip`, { cache: 'no-store', signal: AbortSignal.timeout?.(1500) });
    const j = await r.json(); return Array.isArray(j.ips) ? j : null;
  } catch { return null; }
}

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
  else if (p.ty === 'tx' && typeof p.text === 'string') { ph.tx = false; operatorRadio(p.text, +p.ch >= 1 && +p.ch <= 8 ? +p.ch : ph.ch || 1, { src: id }); // canal demandé (touche « à toutes les unités » : canal Commun) bus.emit('radiolink', host); }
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
  const spoken = !m.mute, withVoice = spoken && !m.mine && m.kind !== 'cta' && neuralReady() && host.via !== 'b'; // Bluetooth trop lent pour la voix enregistrée : le téléphone lit lui-même
  const by = [...phones.values()].some((ph) => (m.kind !== 'tactique' && (ph.ch || 1) === 1) || ph.ch === m.ch) || m.kind === 'renfort' || m.sos;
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
  const wav = caserne.enabled && neuralReady() && host.via !== 'b';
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
  if (host.via?.w) host.mode = 'wifi'; else if (host.via === 'b') host.mode = 'bt';
  const box = el('div', {});
  let relay = null, relayChecked = false, ipPick = 0, btBusy = false;
  const setMode = async (m) => {
    host.mode = m; relayChecked = false;
    if (m === 'net') { if (host.via) switchRoom(null); }
    else if (m === 'bt') { if (host.via !== 'b') switchRoom('b'); }
    draw();
    if (m === 'wifi') await checkRelay();
  };
  const checkRelay = async () => {
    relay = await relayInfo(); relayChecked = true;
    if (host.mode !== 'wifi') return;
    if (relay?.ips.length) { const ip = relay.ips[Math.min(ipPick, relay.ips.length - 1)]; if (host.via?.w !== ip) switchRoom({ w: ip }); }
    draw();
  };
  const tabs = () => el('div', { class: 'pair-tabs' }, ...[['net', '🌐 Internet'], ['wifi', '📶 Wi-Fi sans Internet'], ['bt', '🔵 Bluetooth']].map(([m, t]) =>
    el('button', { class: `btn sm ${host.mode === m ? 'primary' : ''}`, onclick: () => setMode(m) }, t)));
  const appLine = () => el('p', { class: 'small' }, '📲 Appli Android « URGENCE 18 Radio » (gratuite) : ', el('a', { href: APP_URL(), target: '_blank', rel: 'noopener' }, 'la télécharger'), host.mode === 'net' ? ' — facultative en mode Internet.' : ' — obligatoire pour ce mode.');
  const stateLine = (n) => el('p', { class: `pair-state ${n ? 'ok' : ''}` }, n ? `✔ ${n} radio${n > 1 ? 's' : ''} connectée${n > 1 ? 's' : ''} (${viaName(host.via)}) : la radio passe par le téléphone.` : host.via === 'b' ? 'Aucun téléphone connecté en Bluetooth pour l\'instant.' : host.up ? 'En attente du téléphone…' : 'Connexion à la liaison…');
  const draw = () => {
    if (!host.code) return;
    const n = phones.size, head = [el('button', { class: 'btn ghost close', onclick: close }, '✕'), el('h2', {}, '📻 La radio sur votre téléphone'), tabs()];
    const foot = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, el('button', { class: 'btn', onclick: () => { closeRoom(); close(); } }, 'Déconnecter la radio'), el('button', { class: 'btn primary', onclick: close }, 'Fermer'));
    if (host.mode === 'wifi' && !host.via?.w) { // programme pas encore lancé
      box.replaceChildren(...head,
        el('p', {}, relayChecked ? '⚠ Le petit programme « Radio sans Internet » ne tourne pas sur cet ordinateur.' : 'Recherche du petit programme sur cet ordinateur…'),
        el('ol', {}, el('li', {}, 'Téléchargez le programme : ', el('a', { href: RELAY_URL(), download: 'Radio-sans-internet.cmd' }, 'Radio-sans-internet.cmd'), ' (gratuit, rien à installer). Si le navigateur avertit que ce type de fichier peut être dangereux, choisissez « Conserver ».'),
          el('li', {}, 'Double-cliquez dessus. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur « Informations complémentaires » puis « Exécuter quand même ».'),
          el('li', {}, 'Si le pare-feu Windows demande l\'autorisation, cochez « Réseaux privés » et cliquez sur « Autoriser ».'),
          el('li', {}, 'Laissez sa fenêtre ouverte pendant la partie, puis cliquez sur « Réessayer ».'),
          el('li', {}, 'Si Chrome demande d\'accéder aux appareils du réseau local, cliquez sur « Autoriser ».')),
        el('p', { class: 'muted small' }, 'L\'ordinateur et le téléphone doivent être sur le même Wi-Fi (une box, ou le partage de connexion du téléphone). Internet n\'est pas nécessaire. Sur le téléphone, il faut l\'appli Android.'),
        appLine(), el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' }, el('button', { class: 'btn primary', onclick: checkRelay }, 'Réessayer')), foot);
      return;
    }
    if (host.mode === 'bt' && !btSupported()) {
      box.replaceChildren(...head, el('p', {}, '⚠ Ce navigateur ne sait pas utiliser le Bluetooth. Ouvrez le jeu dans Google Chrome ou Microsoft Edge sur l\'ordinateur (qui doit avoir le Bluetooth).'), appLine(), foot);
      return;
    }
    const url = radioUrl(host.code), link = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Adresse de la radio' });
    const steps = host.mode === 'net'
      ? [el('li', {}, 'Ouvrez l\'appareil photo du téléphone et visez ce QR code (ou scannez-le avec l\'appli URGENCE 18 Radio).'), el('li', {}, 'Touchez le lien qui s\'affiche : la radio s\'ouvre (dans l\'appli si elle est installée).'), el('li', {}, 'Maintenez le bouton d\'allumage de la radio.')]
      : host.mode === 'wifi'
        ? [el('li', {}, 'Mettez le téléphone sur le même Wi-Fi que cet ordinateur.'), el('li', {}, 'Scannez ce QR code avec l\'appareil photo ou l\'appli URGENCE 18 Radio : la radio s\'ouvre dans l\'appli.'), el('li', {}, 'Maintenez le bouton d\'allumage de la radio.')]
        : [el('li', {}, 'Allumez le Bluetooth du téléphone et de l\'ordinateur.'), el('li', {}, 'Scannez ce QR code avec l\'appareil photo ou l\'appli URGENCE 18 Radio, puis allumez la radio (elle se rend visible).'), el('li', {}, 'Cliquez ci-dessous sur « Connecter un téléphone » et choisissez le téléphone dans la liste.')];
    const extra = [];
    if (host.mode === 'wifi' && relay?.ips.length > 1) extra.push(el('p', { class: 'small' }, 'Adresse de cet ordinateur : ', el('select', { onchange: (e) => { ipPick = +e.target.value; checkRelay(); } }, ...relay.ips.map((ip, i) => el('option', { value: i, selected: ip === host.via?.w }, ip))), ' (changez si le téléphone ne trouve pas l\'ordinateur)'));
    if (host.mode === 'bt') extra.push(el('div', { class: 'vb-row' }, el('button', { class: 'btn primary', disabled: btBusy, onclick: async () => {
      btBusy = true; draw();
      try { const name = await host.link.add(); toast(`🔵 ${name} connecté en Bluetooth.`, 'ok'); } catch (e) { if (e?.name !== 'NotFoundError') toast('Bluetooth : connexion impossible. Vérifiez que la radio est allumée dans l\'appli, puis réessayez.', 'warn', 6000); }
      btBusy = false; draw();
    } }, btBusy ? 'Connexion…' : '🔵 Connecter un téléphone')));
    box.replaceChildren(...head,
      el('div', { class: 'radio-pair' },
        el('div', { class: 'qr', html: qrSvg(url) }),
        el('div', {}, el('ol', {}, ...steps),
          host.mode === 'net' ? el('p', { class: 'pair-code' }, 'Code à taper sur la radio si besoin : ', el('b', {}, prettyCode(host.code))) : null,
          ...extra, stateLine(n),
          host.mode === 'net' ? el('div', { class: 'vb-row' }, link, el('button', { class: 'btn sm', onclick: () => navigator.clipboard?.writeText(url).then(() => toast('Lien copié.', 'ok'), () => link.select()) }, 'Copier le lien')) : null)),
      appLine(),
      el('p', { class: 'muted small' }, host.mode === 'net' ? 'Le code est secret : ne donnez ce QR code qu\'aux personnes qui jouent avec vous (plusieurs radios peuvent se connecter). Il faut Internet sur les deux appareils.'
        : host.mode === 'wifi' ? 'Sans Internet : les messages passent par le Wi-Fi, grâce au petit programme ouvert sur cet ordinateur (gardez sa fenêtre ouverte).'
          : 'En Bluetooth, la voix enregistrée des équipes est remplacée par la voix du téléphone (le Bluetooth est trop lent pour le son). Restez à moins de 10 mètres.',
      ' Tant qu\'une radio est connectée, les messages ne sortent plus de l\'ordinateur.'),
      foot);
  };
  const off = bus.on('radiolink', () => { if (!box.isConnected) { off(); return; } draw(); });
  draw();
  if (host.mode === 'wifi') checkRelay();
  else if (host.mode === 'bt' && host.via !== 'b') switchRoom('b');
  return box;
}
export { tuned };
