// Radio sur l'ordinateur : canaux (qui est où), canal écouté, et parler à la radio (micro maintenu ou clavier).
import { $, el, bus, toast } from './util.js';
import { G } from './game.js';
import { CHANNELS, channel, channelTitle, members, tuned } from './channels.js';
import { operatorRadio } from './radiotalk.js';
import { phones, phoneView } from './radiohost.js';
import { Ptt, pttSupported } from './ptt.js';
import { sound, setVolume } from './radiofx.js';
import { audioState } from './audio.js';
import { voiceState, startListening, stopListening } from './voice.js';
import { stopRadioVoice } from './radiovoice.js';
import { STATUS } from './data/stations.js';

let ui = {};
const phoneOn = (n) => [...phones.values()].filter((p) => (p.ch || 1) === n);

export function initRadioUI(o) {
  ui = o;
  $('#btnPhoneRadio').addEventListener('click', () => ui.showModal(phoneView(ui.hideModal)));
  $('#radioTalk').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#radioInput'); transmit(i.value); i.value = ''; });
  const b = $('#btnPtt');
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); press(); });
  for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, release);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); if (!e.repeat) press(); } });
  document.addEventListener('keyup', (e) => { if (e.key === 'F3') { e.preventDefault(); release(); } });
  window.addEventListener('blur', () => { if (talking) release(); });
  for (const ev of ['vehicle:update', 'radiolink', 'call:closed', 'call:update']) bus.on(ev, later);
  draw();
}

let timer = null;
const later = () => { timer ||= setTimeout(() => { timer = null; draw(); }, 400); };
function draw() {
  const n = phones.size, b = $('#btnPhoneRadio');
  b.textContent = n ? `📻 Connecté${n > 1 ? ` (${n})` : ''}` : '📻 Téléphone';
  b.classList.toggle('ok', n > 0);
  $('#chanBar').replaceChildren(el('div', { class: 'chan-now' }, `Canal ${tuned.pc} · ${tuned.pc >= 5 ? `${channel(tuned.pc).nom} · ${channelTitle(tuned.pc)}` : channelTitle(tuned.pc)}`), ...CHANNELS.map((c) => {
    const l = members(c.n), free = c.n >= 5 && !l.length;
    return el('button', { type: 'button', class: `chan ${tuned.pc === c.n ? 'on' : ''} ${free ? 'free' : ''}`, 'aria-pressed': tuned.pc === c.n ? 'true' : 'false', title: `${channel(c.n).long} — ${channelTitle(c.n)} (${l.length} équipe${l.length > 1 ? 's' : ''})`, onclick: () => tune(c.n),
      'aria-label': `Canal ${c.n}, ${channelTitle(c.n)}` }, el('b', {}, c.n), el('small', {}, l.length || '–'), phoneOn(c.n).length ? el('i', { title: 'Votre téléphone est sur ce canal' }) : null);
  }));
  $('#radioInput').placeholder = `Canal ${tuned.pc} (${channel(tuned.pc).nom})…`;
  if ($('[data-pane="canaux"]').classList.contains('active')) renderChannels();
}
export function tune(n) {
  if (n === tuned.pc) return;
  tuned.pc = n; stopRadioVoice();
  setVolume(audioState.volume); if (!audioState.muted) sound.channel();
  draw(); ui.renderRadio();
}

// Onglet « Canaux » : toutes les équipes, canal par canal
export function renderChannels() {
  const chip = (v) => el('span', { class: 'vchip', style: `background:${STATUS[v.status]?.color}`, title: `${v.id} — ${STATUS[v.status]?.label} · ${v.crew.join(', ')}` }, v.id);
  const open = new Set([...document.querySelectorAll('#chanList details[open]')].map((d) => d.dataset.n));
  $('#chanList').replaceChildren(...CHANNELS.map((c) => {
    const l = members(c.n), act = l.filter((v) => !['dispo', 'selection'].includes(v.status)), idle = l.filter((v) => ['dispo', 'selection'].includes(v.status)), ph = phoneOn(c.n);
    return el('div', { class: `chan-card ${tuned.pc === c.n ? 'on' : ''}` },
      el('div', { class: 'cc-h' }, el('b', { class: 'cc-n' }, c.n), el('div', {}, el('b', {}, channelTitle(c.n)), el('small', { class: 'muted' }, c.n >= 5 ? channel(c.n).long : c.desc)),
        tuned.pc === c.n ? el('span', { class: 'cc-on' }, 'vous écoutez') : el('button', { class: 'btn sm', onclick: () => tune(c.n) }, 'Écouter')),
      ph.length ? el('div', { class: 'cc-ph' }, ...ph.map((p) => el('span', {}, `📻 ${ph.length > 1 || phones.size > 1 ? 'Une radio' : 'Votre téléphone'}${p.tx ? ' parle…' : ''}`))) : null,
      act.length ? el('div', { class: 'vs' }, ...act.map(chip)) : null,
      idle.length ? el('details', { dataset: { n: c.n }, open: open.has(String(c.n)) || null }, el('summary', {}, `${idle.length} disponible${idle.length > 1 ? 's' : ''} au centre`), el('div', { class: 'vs' }, ...idle.map(chip))) : null,
      !l.length ? el('small', { class: 'muted' }, 'Personne sur ce canal pour l\'instant.') : null);
  }));
}

// ---------- Parler ----------
function transmit(text) {
  if (!text.trim()) { toast('Rien à transmettre : écrivez ou dites un message.', 'warn'); return; }
  stopRadioVoice(); operatorRadio(text, tuned.pc);
}
const ptt = pttSupported ? new Ptt() : null;
let talking = false, micBack = false;
function press() {
  if (talking) return;
  if (!ptt) { toast('Le micro n\'est pas disponible dans ce navigateur : écrivez votre message radio.', 'warn'); $('#radioInput').focus(); return; }
  talking = true;
  micBack = voiceState.wanted; if (micBack) stopListening(); // le micro de l'appel se coupe pendant qu'on parle à la radio
  stopRadioVoice(); setVolume(audioState.volume); if (!audioState.muted) sound.talk();
  const b = $('#btnPtt'); b.classList.add('on'); b.textContent = 'Parlez…';
  ptt.start((t) => { $('#radioInput').value = t; }, (e) => toast(e === 'not-allowed' ? 'Accès au micro refusé : autorisez-le dans le navigateur.' : 'Micro indisponible pour la radio : écrivez votre message.', 'warn'));
}
async function release() {
  if (!talking || !ptt) return;
  const b = $('#btnPtt'); if (b.classList.contains('wait')) return;
  b.classList.remove('on'); b.classList.add('wait'); b.textContent = 'Envoi…'; if (!audioState.muted) sound.end();
  const t = await ptt.stop();
  b.classList.remove('wait'); b.textContent = 'Parler'; $('#radioInput').value = ''; talking = false;
  if (micBack) startListening();
  transmit(t);
}
