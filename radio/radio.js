// Radio portative (page du téléphone). Elle ne contient pas le jeu : elle échange avec l'ordinateur (v3/js/radiohost.js).
import { el, $ } from '../../v3/js/util.js';
import { makeLink, validCode, prettyCode, muDecode, fromB64, parseAddr, viaTag } from '../../v3/js/radiolink.js';
import { Ptt, pttSupported } from '../../v3/js/ptt.js';
import { sound, setVolume, noise, ctx, speaker } from '../../v3/js/radiofx.js';
import { offerTuto } from './tuto.js';

const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vib = (p) => { try { navigator.vibrate?.(p); } catch {} };
const QUICK = ['Bien reçu.', 'Répétez votre message.', 'Quelle est votre position ?', 'Faites-moi un bilan.', 'Dans combien de temps arrivez-vous ?', 'Renfort accordé.', 'Renfort refusé.', 'Essai radio, me recevez-vous ?', 'À tous, qui est à l\'écoute ?'];
const LABELS = ['Reçu', 'Répétez', 'Position', 'Bilan', 'Délai', 'Accordé', 'Refusé', 'Essai', 'À tous'];
const DEFAULT = ['Commun', 'Pompiers', 'Police', 'SAMU', 'Inter 1', 'Inter 2', 'Inter 3', 'Inter 4'].map((nom, i) => ({ n: i + 1, nom, titre: nom, c: 0, l: [] }));

const APP = !!window.U18Android; // dans l'appli Android URGENCE 18 Radio
const S = { on: false, booting: false, code: null, via: null, link: null, up: false, pcAt: 0, ch: 1, vol: +(LS.get('u18-radio-vol') ?? 7), view: 'home', sel: 0, log: [], channels: DEFAULT, poste: '', batt: 1, digits: '', lock: false, tx: null, rx: null, alert: null, flash: null };
if (!(S.vol >= 0 && S.vol <= 10)) S.vol = 7;
const pcOn = () => S.up && Date.now() - S.pcAt < 32000;
const chan = () => S.channels[S.ch - 1] || DEFAULT[S.ch - 1];
const hears = (m) => S.ch === 1 || m.ch === S.ch || m.kind === 'renfort' || m.sos;
const pending = () => [...S.log].reverse().find((m) => m.rf);

// ---------- Mise à l'échelle ----------
function fit() { $('#stage').style.transform = `scale(${Math.min(innerWidth / 390, innerHeight / 780)})`; }
addEventListener('resize', fit); fit();

// ---------- Écran ----------
const topBar = () => el('div', { class: 's-top' }, el('span', { class: 'bars', title: 'Liaison' }, ...[1, 2, 3, 4].map((i) => el('i', { class: pcOn() || (S.up && i < 2) ? 'on' : '' }))),
  el('span', {}, pcOn() ? 'Ordi connecté' : S.code ? 'Ordi non trouvé' : 'Sans liaison'), el('span', { class: 'sp' }), S.lock ? el('span', {}, 'Verrou') : null, S.vol === 0 ? el('span', {}, 'Muet') : null,
  el('span', { class: `batt ${S.batt < 0.2 ? 'low' : ''}` }, el('i', { style: `width:${Math.round(S.batt * 100)}%` })), el('span', {}, new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })));
const soft = (l = '', r = '') => el('div', { class: 's-soft' }, el('span', {}, l), el('span', {}, r));
const banner = (t, c = '') => el('div', { class: `s-ban ${c}` }, t);
const hm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const who = (m) => (m.mine ? (m.by === S.link?.id ? 'Vous' : m.by === 'pc' ? 'Vous (ordi)' : 'Autre radio') : m.from);

function lists() {
  if (S.view === 'quick') return { title: 'Messages prêts', items: QUICK.map((q, i) => [i + 1, q]), ok: (i) => { home(); transmit(QUICK[i]); }, l: 'Envoyer' };
  if (S.view === 'chans') return { title: 'Canaux', items: S.channels.map((c) => [c.n, c.titre, c.c]), ok: (i) => { home(); setChannel(i + 1); }, l: 'Choisir' };
  if (S.view === 'who') { const c = chan(); return { title: `Canal ${S.ch} : ${c.c} équipe${c.c > 1 ? 's' : ''}`, items: c.l.length ? c.l.map(([id, st]) => ['', id, st]) : [['', 'Personne sur ce canal']], ok: () => home(), l: 'OK' }; }
  if (S.view === 'log') { const l = S.log.filter(hears).slice().reverse(); return { title: 'Historique', items: l.length ? l.map((m) => ['', `${who(m)} : ${m.text}`, hm(m.t)]) : [['', 'Aucun message']], ok: (i) => { const m = l[i]; home(); if (m) replay(m); }, l: 'Écouter' }; }
  return null;
}
let bootEl = null;
function draw() {
  const s = $('#screen'), led = $('#led');
  $('#stage').className = S.on ? 'on' : 'off';
  led.className = !S.on ? '' : S.tx ? 'r' : S.rx || S.alert ? 'o' : pcOn() ? 'g' : '';
  s.className = S.on && !S.booting ? 'lit' : '';
  if (S.booting) { s.replaceChildren(bootEl); return; }
  if (!S.on) { s.replaceChildren(el('div', { class: 'hint' }, 'Maintenez le bouton d\'allumage (en haut à gauche) pour allumer')); return; }
  const c = chan(), out = [topBar()];
  const L = lists();
  if (S.tx) {
    out.push(banner(S.tx.sent ? 'Envoi…' : 'ÉMISSION', 'tx'), el('div', { class: 's-main' }, el('div', { class: 'big' }, `Vers canal ${S.ch}`), el('div', { class: 'dim' }, c.titre), el('p', { class: 'rxt' }, S.tx.text || 'Parlez maintenant…')), soft(S.tx.sent ? '' : 'Relâchez', S.tx.sent ? '' : 'pour envoyer'));
  } else if (S.flash) {
    out.push(banner(S.flash.title, S.flash.cls), el('div', { class: 's-main' }, ...S.flash.body), soft('', ''));
  } else if (S.alert) {
    const a = S.alert;
    out.push(banner('ALERTE DÉPART', 'al'), el('div', { class: 's-main alarm' }, el('div', { class: 'big' }, a.motif || 'Intervention'), el('p', { class: 'rxt' }, el('b', {}, a.lieu || ''), el('br'), (a.units || []).join(', '), el('br'), el('span', { class: 'dim' }, a.station || ''))), soft('Reçu', 'Couper'));
  } else if (!S.code) {
    out.push(banner('Liaison avec l\'ordinateur', 'dead'), el('div', { class: 's-main' }, APP ? 'Scannez le QR code de l\'ordinateur (touche gauche), ou tapez le code affiché (bouton « 📻 Téléphone », dans Radio).' : 'Tapez le code affiché sur l\'ordinateur (bouton « 📻 Téléphone », dans Radio).', el('div', { class: 'digits' }, prettyCode(S.digits.padEnd(9, '_')))), soft(APP ? 'Scanner' : '', S.digits ? 'Effacer' : ''));
  } else if (S.rx) {
    const p = S.rx.rf;
    out.push(banner(p ? 'DEMANDE DE RENFORT' : S.rx.sos ? 'URGENCE' : 'RÉCEPTION', S.rx.sos ? 'al' : 'rx'), el('div', { class: 's-main' }, el('div', { class: 'big' }, who(S.rx)), el('div', { class: 'dim' }, `Canal ${S.rx.ch} · ${S.channels[S.rx.ch - 1]?.titre || ''}`), el('p', { class: 'rxt' }, S.rx.text)), p ? soft('Accorder', 'Refuser') : soft('Reçu', 'Couper'));
  } else if (L) {
    const n = 5, top = Math.max(0, Math.min(S.sel - 2, L.items.length - n));
    out.push(banner(L.title, 'dead'), el('div', { class: 's-main' }, ...L.items.slice(top, top + n).map(([k, t, r], i) => el('div', { class: `li ${top + i === S.sel ? 'on' : ''}` }, k !== '' ? el('b', {}, k) : null, el('span', {}, t), r != null ? el('small', {}, r) : null))), soft(L.l, 'Retour'));
  } else {
    const p = pending(), last = p || S.log.filter(hears).at(-1);
    out.push(banner(pcOn() ? (p ? 'Renfort à accorder' : 'À L\'ÉCOUTE') : S.up ? 'Ordinateur non trouvé' : 'Recherche du réseau…', pcOn() ? (p ? 'rx' : '') : 'dead'),
      el('div', { class: 's-main' }, el('div', { class: 'chl' }, el('span', { class: 'n' }, S.ch), el('div', {}, el('b', {}, c.nom), el('small', {}, c.n >= 5 && c.titre !== c.nom ? `${c.titre} · ` : '', `${c.c} équipe${c.c > 1 ? 's' : ''}`))),
        pcOn() ? el('div', { class: 'lastm' }, last ? [el('b', {}, `${who(last)} · ${hm(last.t)}`), el('p', {}, last.text)] : el('p', { class: 'dim' }, 'Aucun message. Maintenez PARLER pour appeler.'))
          : el('div', { class: 'lastm dim' }, S.via && !APP ? `Ce mode (${S.via === 'b' ? 'Bluetooth' : 'Wi-Fi sans Internet'}) a besoin de l'appli Android URGENCE 18 Radio. Touche 0 : changer de code.` : S.via ? `Mode ${S.via === 'b' ? 'Bluetooth : l\'ordinateur doit cliquer sur « Connecter un téléphone »' : `Wi-Fi sans Internet (ordinateur ${S.via.w})`}. Code : ${prettyCode(S.code)}. Touche 0 : changer de code.` : `Ouvrez URGENCE 18 V3 sur l'ordinateur, puis « 📻 Téléphone » dans le panneau Radio. Code : ${prettyCode(S.code)}. Touche 0 : changer de code.`)),
      p ? soft('Accorder', 'Refuser') : soft('Messages', 'Canaux'));
  }
  s.replaceChildren(...out);
}
const home = () => { S.view = 'home'; S.sel = 0; draw(); };
const open = (v, sel = 0) => { S.view = v; S.sel = sel; draw(); };
let flashT = null;
function flash(title, body, ms = 1300, cls = 'dead') { S.flash = { title, cls, body: [].concat(body) }; draw(); clearTimeout(flashT); flashT = setTimeout(() => { S.flash = null; draw(); }, ms); }

// ---------- Allumage ----------
let wl = null;
async function awake() { try { if (S.on && !wl) { wl = await navigator.wakeLock?.request('screen'); wl?.addEventListener('release', () => { wl = null; }); } } catch {} }
async function powerOn() {
  S.on = S.booting = true; setVolume(volume()); ctx();
  try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch {} // débloque la voix (iPhone) pendant l'appui
  sound.boot(); vib(60); awake();
  if (S.code) connect(S.code, S.via); // la liaison se fait pendant le démarrage
  bootEl = el('div', { class: 'white' }); draw(); await wait(420);
  const fill = el('i'), txt = el('small', {}, 'Démarrage…');
  bootEl = el('div', { class: 'boot' }, el('b', {}, 'URGENCE ', el('em', {}, '18')), el('div', { class: 'bar' }, fill), txt); draw();
  for (const [p, t] of [[18, 'Test de l\'écran… OK'], [38, 'Test du haut-parleur… OK'], [58, pttSupported ? 'Micro… OK' : 'Micro… non disponible'], [80, 'Recherche du réseau…'], [100, 'Chargement des canaux…']]) { if (!S.on) return; fill.style.width = `${p}%`; txt.textContent = t; await wait(420); }
  if (!S.on) return;
  S.booting = false; sound.ready(); vib([40, 60, 40]); home();
  await wait(700); if (S.on && S.code) announce(`Canal ${S.ch}. ${chan().nom}.`);
}
function powerOff() {
  cutSpeech(); ptt?.cancel(); sound.off(); vib(80);
  S.link?.send('bye'); setTimeout(() => { if (!S.on) { S.link?.close(); S.link = null; S.up = false; } }, 300);
  Object.assign(S, { on: false, booting: false, tx: null, rx: null, alert: null, flash: null, view: 'home' }); wl?.release?.().catch(() => {}); draw();
}
function holdButton(b, ms, go, progress, tap = null) {
  let t = null, t0 = 0, raf = 0;
  const stop = () => { clearTimeout(t); cancelAnimationFrame(raf); t = null; progress?.(0); b.classList.remove('on'); };
  let tapped = 0;
  const maybeTap = () => { if (t && performance.now() - t0 < 800) { stop(); tapped = performance.now(); tap(); } };
  if (tap) { b.addEventListener('pointerup', maybeTap); b.addEventListener('touchend', maybeTap); b.addEventListener('click', () => { if (performance.now() - tapped > 1000 && performance.now() - t0 < 1500 && !b.classList.contains('on')) { tapped = performance.now(); tap(); } }); } // appui court
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); ctx(); b.classList.add('on'); t0 = performance.now(); const step = () => { progress?.(Math.min(1, (performance.now() - t0) / ms)); raf = requestAnimationFrame(step); }; step(); t = setTimeout(() => { stop(); go(); }, ms); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
  b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) go(); });
}
holdButton($('#power'), 1000, () => (S.on ? powerOff() : powerOn()), (p) => { $('#powerFill').style.width = `${p * 100}%`; });
holdButton($('#sos'), 1000, () => { if (!S.on || S.booting) return; if (!pcOn()) { sound.deny(); return; } sound.sos(); vib([300, 100, 300, 100, 300]); S.link.send('sos', { ch: S.ch }); flash('APPEL D\'URGENCE', el('div', { class: 'big' }, 'Silence radio demandé à toutes les équipes'), 2600, 'al'); },
  null, () => { // appui court sur le bouton orange : les Paramètres de l'appli
    if (APP && typeof window.U18Android.settings === 'function') { window.U18Android.settings(); return; }
    let v = ''; try { v = window.U18Android?.version?.() || ''; } catch { /* rien */ }
    const box = el('div', { class: 'tt dim' }, el('div', { class: 'tt-bub', style: 'left:12px;right:12px;top:50%;transform:translateY(-50%)' },
      el('h3', {}, '⚙ Paramètres'),
      el('p', {}, APP ? `Les Paramètres arrivent avec la version 1.2 de l'appli. Vous avez la version ${v || 'ancienne'}. Installez la mise à jour (réglages gardés). Maintenir ce bouton 1 seconde : appel d'urgence.` : 'Les Paramètres sont dans l\'appli Android URGENCE 18 Radio. Ici, maintenir ce bouton 1 seconde fait l\'appel d\'urgence.'),
      el('div', { class: 'tt-b' }, el('button', { class: 'tt-skip', onclick: () => box.remove() }, 'Fermer'), el('span', { class: 'sp' }), APP || /android/i.test(navigator.userAgent) ? el('button', { class: 'tt-go', onclick: () => { box.remove(); location.href = 'https://joshuacanu368-blip.github.io/urgence18/app/radio-android.html'; } }, 'Mettre à jour') : null)));
    for (const ev of ['pointerdown', 'pointerup', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation());
    document.body.append(box);
  });

// ---------- Liaison ----------
function connect(code, via = null) {
  if (S.link) { S.link.close(); S.link = null; }
  S.code = code; S.via = via; S.pcAt = 0; S.up = false; LS.set('u18-radio-code', code + viaTag(via));
  try { window.U18Android?.setAddr(code + viaTag(via)); } catch {} // appli : en Wi-Fi sans Internet, passer par le Wi-Fi
  S.link = makeLink({ role: 'tel', code, via, onError: (e) => { sound.deny(); flash('BLUETOOTH', [e, el('div', { class: 'dim' }, 'Allumez le Bluetooth, puis éteignez et rallumez la radio.')], 4000, 'al'); }, onMessage: receive, onState: (up) => { S.up = up; if (up) S.link.send('hello', { ch: S.ch }); if (!S.booting) draw(); } });
}
let wasOn = false;
setInterval(() => {
  if (!S.on || S.booting) return;
  if (S.link && S.up) S.link.send(pcOn() ? 'ping' : 'hello', { ch: S.ch });
  if (wasOn && !pcOn()) { sound.deny(); vib(200); }
  wasOn = pcOn();
  if (!S.tx && !S.rx) draw();
}, 8000);

// annonce de la caserne : « Départ VSAV 1. Malaise, Aurillac… », après les tonalités
function waitWav(m) { m.wav = new Promise((done) => { audio.set(m.id, { got: 0, parts: [], done }); setTimeout(() => done(null), 9000); }).then((w) => { audio.delete(m.id); return w; }); }
function announceAlert(p) {
  if (!p.say) return;
  const m = { id: p.id, t: Date.now(), from: p.station, text: `${(p.units || []).join(', ')} — ${p.motif || ''}`, say: p.say, v: p.v, kind: 'alerte', ch: 1 };
  if (p.a) waitWav(m);
  setTimeout(() => { if (!S.on) return; queue.unshift(m); pump(); }, 2200);
}
const audio = new Map(); // id du message -> { got, n, parts, done }
function receive(p) {
  const first = !pcOn(); S.pcAt = Date.now();
  if (p.ty === 'bye') { S.pcAt = 0; draw(); return; }
  if (first) { wasOn = true; if (S.on && !S.booting) { sound.ready(); draw(); } if (p.ty === 'ping') S.link.send('hello', { ch: S.ch }); }
  if (p.ty === 'state' && Array.isArray(p.channels) && p.channels.length === 8) { S.channels = p.channels; S.poste = p.poste; if (!S.tx && !S.rx && !S.booting) draw(); }
  else if (p.ty === 'log' && p.to === S.link.id) { S.log = p.list || []; if (!S.booting) draw(); }
  else if (p.ty === 'rfdone') { for (const m of S.log) if (p.ids?.includes(m.rf)) m.rf = null; if (!S.booting) draw(); }
  else if (p.ty === 'aud') {
    const a = audio.get(p.id); if (!a) return;
    if (!p.n) { a.done(null); return; }
    a.parts[p.i] = p.d; a.got++; if (a.got === p.n) { try { a.done(muDecode(fromB64(a.parts.join('')))); } catch { a.done(null); } }
  } else if (p.ty === 'alert') { S.alert = p; S.view = 'home'; if (S.on && !S.booting) { sound.alarm(); vib([400, 150, 400, 150, 400]); draw(); clearTimeout(S.alertT); S.alertT = setTimeout(() => { S.alert = null; draw(); }, 14000); announceAlert(p); } else S.alert = null; }
  else if (p.ty === 'msg') {
    const m = p; S.log.push(m); if (S.log.length > 60) S.log.shift();
    if (m.a) waitWav(m);
    if (!S.on || S.booting) return;
    if (m.mine && m.by === S.link.id) { draw(); return; }
    if (hears(m)) enqueue(m); else if (!S.tx && !S.rx) draw();
  }
}

// ---------- Réception : un message à la fois ----------
const queue = []; let playing = false, token = 0, endNow = null;
function enqueue(m) {
  if (m.kind === 'renfort' || m.sos) { queue.unshift(m); if (m.kind === 'renfort') { sound.call(); vib([150, 80, 150]); } } else queue.push(m);
  while (queue.length > 5) queue.splice(queue.findIndex((x) => x.kind === 'causerie') >= 0 ? queue.findIndex((x) => x.kind === 'causerie') : 0, 1);
  pump();
}
async function pump() {
  if (playing) return; playing = true;
  try {
    while (queue.length && S.on) {
      if (S.tx) { await wait(200); continue; }
      const m = queue.shift(); if (Date.now() - m.t > 120000) continue;
      const my = token, wav = m.wav ? await m.wav : null;
      if (my !== token || S.tx || !S.on) continue;
      S.rx = m; draw(); if (!['causerie', 'recu'].includes(m.kind)) vib(70);
      await wait(sound.open());
      if (my === token) await (wav ? playWave(wav) : speak(m.say || '', m.v));
      if (my === token) { sound.close(); await wait(m.rf ? 5000 : m.say ? 500 : 2200); }
      S.rx = null; draw(); await wait(250);
    }
  } finally { playing = false; S.rx = null; if (S.on && !S.booting) draw(); }
}
let node = null, hiss = null;
function playWave(f32) {
  return new Promise((resolve) => {
    const a = ctx(), b = a.createBuffer(1, Math.max(1, f32.length), 8000); b.copyToChannel(f32, 0);
    const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; g.gain.value = 0.85; s.connect(g); g.connect(speaker());
    hiss = noise(0, b.duration + 0.1, 0.03); node = s; endNow = resolve; s.onended = resolve; s.start();
  });
}
let frVoices = [];
const loadVoices = () => { frVoices = (window.speechSynthesis?.getVoices() || []).filter((v) => /^fr/i.test(v.lang)); };
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(text, v = {}, rate = 1.1) {
  if (!text || !('speechSynthesis' in window) || S.vol === 0) return wait(text ? Math.min(6000, 1200 + text.length * 45) : 0);
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text), h = v?.h || 0; let ok = false;
    const fin = () => { if (!ok) { ok = true; resolve(); } };
    u.lang = 'fr-FR'; if (frVoices.length) u.voice = frVoices[h % frVoices.length]; u.rate = rate; u.volume = Math.min(1, 0.15 + S.vol / 10); u.pitch = (v?.g === 'f' ? 1.15 : 0.8) + (h % 5) * 0.03;
    hiss = noise(0, 30, 0.035); u.onend = u.onerror = () => { try { hiss?.stop(); } catch {} fin(); }; endNow = fin; setTimeout(() => { try { hiss?.stop(); } catch {} fin(); }, 2500 + text.length * 95);
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
}
function cutSpeech(all = true) {
  token++; if (all) queue.length = 0;
  try { speechSynthesis.cancel(); } catch {} try { node?.stop(); } catch {} try { hiss?.stop(); } catch {} node = hiss = null; endNow?.(); endNow = null;
}
const announce = (t) => { if (!playing && !S.tx) speak(t, { h: 0, g: 'f' }, 1.15); };
const replay = (m) => { cutSpeech(false); setTimeout(() => { queue.unshift({ ...m, t: Date.now(), wav: m.wav, say: m.say || m.text }); pump(); }, 350); };

// ---------- Émission ----------
const ptt = pttSupported ? new Ptt() : null;
function transmit(text) {
  if (!pcOn()) { sound.deny(); flash('PAS DE LIAISON', 'L\'ordinateur n\'est pas connecté : message non envoyé.', 2000, 'al'); return; }
  cutSpeech(); S.link.send('tx', { text, ch: S.ch }); sound.end(); flash('MESSAGE ENVOYÉ', [el('div', { class: 'dim' }, `Canal ${S.ch} · ${chan().nom}`), el('p', { class: 'rxt' }, text)], 1500, 'tx');
}
function press() {
  if (!S.on || S.booting || S.tx) return;
  if (!pcOn()) { sound.deny(); vib(200); return; }
  if (!ptt) { sound.deny(); flash('MICRO INDISPONIBLE', 'Ce navigateur ne sait pas écouter la voix. Utilisez les touches 1 à 9 (ou ouvrez la radio dans Chrome).', 3500); return; }
  cutSpeech(); S.alert = null; S.flash = null; S.view = 'home'; const tx = S.tx = { text: '', at: Date.now() };
  $('#ptt').classList.add('on'); sound.talk(); vib(40); S.link.send('ptt', { on: 1, ch: S.ch }); draw();
  ptt.start((t) => { if (S.tx === tx) { tx.text = t; draw(); } }, (e) => { if (S.tx !== tx) return; S.tx = null; $('#ptt').classList.remove('on'); sound.deny(); S.link.send('ptt', { on: 0, ch: S.ch }); flash('MICRO', e === 'not-allowed' ? 'Micro refusé : autorisez-le pour ce site dans le navigateur.' : 'Le micro ne répond pas. Utilisez les touches 1 à 9.', 3500); });
}
async function release() {
  const tx = S.tx; if (!tx || tx.sent) return;
  tx.sent = true; $('#ptt').classList.remove('on'); sound.end(); draw();
  const t = await ptt.stop(); if (S.tx !== tx) return;
  S.tx = null;
  if (t) transmit(t); else { S.link?.send('ptt', { on: 0, ch: S.ch }); sound.deny(); flash('RIEN ENTENDU', 'Maintenez PARLER, attendez les trois bips, puis parlez.', 2200); }
}
$('#ptt').addEventListener('pointerdown', (e) => { e.preventDefault(); try { $('#ptt').setPointerCapture(e.pointerId); } catch {} press(); });
for (const ev of ['pointerup', 'pointercancel']) $('#ptt').addEventListener(ev, release);
$('#ptt').addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); press(); } }); $('#ptt').addEventListener('keyup', (e) => { if (e.key === ' ') release(); });

// ---------- Son et canaux ----------
const volume = () => (S.vol / 10) ** 1.4 * 1.1;
function changeVol(d) {
  S.vol = Math.max(0, Math.min(10, S.vol + d)); LS.set('u18-radio-vol', S.vol); setVolume(volume()); sound.volume();
  $('#knobTurn').style.setProperty('--turn', `${S.vol * 7}px`);
  if (S.on && !S.booting && !S.tx) flash('VOLUME', [el('div', { class: 'big' }, S.vol === 0 ? 'Muet' : `${S.vol} / 10`), el('div', { class: 'vol' }, ...Array.from({ length: 10 }, (_, i) => el('i', { class: i < S.vol ? 'on' : '' })))], 1000);
}
function setChannel(n) {
  S.ch = ((n - 1 + 8) % 8) + 1; cutSpeech(); sound.channel(); vib(25);
  S.link?.send('chan', { ch: S.ch }); S.view = 'home'; draw();
  clearTimeout(S.annT); S.annT = setTimeout(() => announce(`Canal ${S.ch}. ${chan().nom}.`), 450);
}
{ // bouton rotatif : toucher à gauche / à droite, ou glisser
  const k = $('#knob'); let x = null, moved = false;
  k.addEventListener('pointerdown', (e) => { e.preventDefault(); k.setPointerCapture?.(e.pointerId); x = e.clientX; moved = false; });
  k.addEventListener('pointermove', (e) => { if (x === null || !S.on || S.booting) return; if (Math.abs(e.clientX - x) > 14) { changeVol(e.clientX > x ? 1 : -1); x = e.clientX; moved = true; } });
  k.addEventListener('pointerup', (e) => { if (x !== null && !moved && S.on && !S.booting) { const r = k.getBoundingClientRect(); changeVol(e.clientX > r.left + r.width / 2 ? 1 : -1); } x = null; });
  k.addEventListener('pointercancel', () => { x = null; });
  $('#knobTurn').style.setProperty('--turn', `${S.vol * 7}px`);
}

// ---------- Touches ----------
function answerRf(m, ok) { S.link?.send('rf', { id: m.rf, ok: ok ? 1 : 0, ch: S.ch }); m.rf = null; cutSpeech(); S.rx = null; ok ? sound.ready() : sound.end(); flash(ok ? 'RENFORT ACCORDÉ' : 'RENFORT REFUSÉ', el('div', { class: 'big' }, m.from), 1500, ok ? '' : 'al'); }
function key(k) {
  if (!S.on || S.booting || S.tx) return;
  if (S.lock && k !== '*') { sound.deny(); flash('CLAVIER VERROUILLÉ', 'Touche * pour déverrouiller.', 1200); return; }
  S.flash = null;
  if (/^[\d*#]$/.test(k)) sound.key(k); else if (!['up', 'down', 'left', 'right'].includes(k)) sound.nav();
  vib(15);
  if (!S.code) { // saisie du code
    if (/^\d$/.test(k) && S.digits.length < 9) { S.digits += k; if (S.digits.length === 9) { if (validCode(S.digits)) connect(S.digits); else sound.deny(); S.digits = ''; } }
    else if (k === 'softL' && APP) window.U18App?.scan();
    else if (k === 'softR' || k === 'no') S.digits = S.digits.slice(0, -1);
    draw(); return;
  }
  if (S.alert) { if (['softL', 'softR', 'yes', 'no', 'ok'].includes(k)) { if (k === 'softL' || k === 'yes') transmit('Bien reçu.'); else cutSpeech(); S.alert = null; draw(); return; } }
  const p = S.rx?.rf ? S.rx : S.view === 'home' && !S.rx ? pending() : null;
  if (p && ['softL', 'yes'].includes(k)) { answerRf(p, true); return; }
  if (p && ['softR', 'no'].includes(k)) { answerRf(p, false); return; }
  if (S.rx) {
    if (k === 'softL' || k === 'yes') { const m = S.rx; cutSpeech(false); S.link?.send('ack', { id: m.id, ch: S.ch }); S.rx = null; draw(); return; }
    if (k === 'softR' || k === 'no') { cutSpeech(); S.rx = null; draw(); return; }
  }
  const L = lists();
  if (L) {
    if (k === 'up' || k === 'down') { sound.nav(); S.sel = (S.sel + (k === 'up' ? -1 : 1) + L.items.length) % L.items.length; draw(); return; }
    if (['ok', 'softL', 'yes'].includes(k)) { L.ok(S.sel); return; }
    if (['softR', 'no'].includes(k)) { home(); return; }
    if (/^[1-9]$/.test(k) && S.view !== 'log' && S.view !== 'who' && +k <= L.items.length) { L.ok(+k - 1); return; }
  }
  if (k === 'up') changeVol(1); else if (k === 'down') changeVol(-1);
  else if (k === 'left') setChannel(S.ch - 1); else if (k === 'right') setChannel(S.ch + 1);
  else if (k === 'softL') open('quick'); else if (k === 'softR') open('chans', S.ch - 1);
  else if (k === 'ok') open('who');
  else if (k === 'yes') transmit(QUICK[0]);
  else if (k === 'no') { cutSpeech(); home(); }
  else if (k === '#') { const m = S.log.filter((x) => hears(x) && !x.mine).at(-1); if (m) replay(m); else flash('HISTORIQUE', 'Aucun message à réécouter.'); }
  else if (k === '*') { S.lock = !S.lock; flash(S.lock ? 'CLAVIER VERROUILLÉ' : 'CLAVIER DÉVERROUILLÉ', S.lock ? 'Le bouton PARLER marche toujours.' : ''); }
  else if (k === '0') { if (pcOn()) open('log'); else { S.link?.close(); S.link = null; S.code = null; S.via = null; S.up = false; LS.set('u18-radio-code', ''); draw(); } }
  else if (/^[1-9]$/.test(k)) transmit(QUICK[+k - 1]);
}
for (const [k, l] of [...LABELS.map((x, i) => [String(i + 1), x]), ['*', 'Verrou'], ['0', 'Historique'], ['#', 'Réécouter']]) $('#keys').append(el('button', { dataset: { k }, 'aria-label': `Touche ${k} : ${l}` }, el('b', {}, k), el('small', {}, l)));
const bind = (b, k) => { b.addEventListener('pointerdown', (e) => { e.preventDefault(); key(k); }); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) key(k); }); };
for (const b of document.querySelectorAll('#keys button')) bind(b, b.dataset.k);
for (const b of document.querySelectorAll('#dpad button')) bind(b, b.dataset.d);
for (const id of ['softL', 'softR', 'yes', 'no']) bind($(`#${id}`), id);

// ---------- Divers ----------
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (S.tx) release(); } else { wl = null; awake(); S.link?.wake(); if (S.up) S.link.send('hello', { ch: S.ch }); } });
addEventListener('pagehide', () => S.link?.send('bye'));
addEventListener('hashchange', readCode);
navigator.getBattery?.().then((b) => { const f = () => { S.batt = b.level; }; f(); b.addEventListener('levelchange', f); }).catch(() => {});
function readCode() {
  const a = parseAddr(decodeURIComponent(location.hash.slice(1))) || parseAddr(LS.get('u18-radio-code'));
  if (a) { const same = a.code === S.code && viaTag(a.via) === viaTag(S.via); if (S.on && !same) connect(a.code, a.via); else if (!S.on) { S.code = a.code; S.via = a.via; LS.set('u18-radio-code', a.code + viaTag(a.via)); } }
  draw();
}
readCode();
window.RADIO = { S, transmit, key, press, release }; // pour les essais

// didacticiel (1re fois) ou nouveautés (après une mise à jour de l'appli)
setTimeout(offerTuto, 700);
