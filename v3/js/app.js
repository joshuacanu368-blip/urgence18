// URGENCE 18 — interface : relie téléphonie, conversation, voix, localisation, carte, moyens, radio, notation.
import { $, $$, el, esc, bus, fmtDuration, fmtTime, fmtDate, fmtDist, haversine, toast, sim, api } from './util.js';
import { G, activeCall, callById, initWorld, newCall, pickup, hold, resume, hangup, select, operatorSays, tick, confirmLocation, engage, close, startMode, informService, locateCaller, addLine, ringState, muteRing, setPace, callNow, CALL_PACE, pickFresh, callBack, cancelCallBack, canCallBack, transfer, canTransfer, transferTargets, linkCall, canLink, linkTargets, canAddColleague, addColleagueFiche, colleagueFiches } from './game.js';
import { openWizard } from './wizard.js';
import { initLayout, editLayout } from './layout.js';
import { ensureLogin, logout, account, renewCode, ensureCode, showCode } from './auth.js';
import { startArchive, mainCourante, radioHistory, clearRadioHistory, byDay } from './archive.js';
import { offerTutorial, replayFull, replayNews, setTourView } from './tutorial.js';
import { cloudEnabled, cloudLinked, cloudState, pull, push } from './cloud.js';
import * as R from './rewards.js';
import { SEASONS, currentSeason } from './data/scenarios-extra.js';
import { autoFillState, FILL_MODES } from './autofill.js';
import { radioVoice, stopRadioVoice, testRadioVoice } from './radiovoice.js';
import { caserne, testCaserne } from './caserne.js';
import { applyPurchases, earn, money, fmtMoney, shopView } from './shop.js';
import { infoItems, makeBilan, transmitBilan, bilanTargets } from './bilan.js';
import { neural, checkInstalled, download, removeVoices, PACKS, MODELS, installedVoices, neuralReady, warmUp, testVoice } from './neural.js';
import * as fleet from './fleet.js';
import * as M from './map.js';
import { initMapScreen } from './mapscreen.js';
import { renderTicket, refreshDuration, refreshFicheMeta, proposedMeans, partnerServices } from './ticket.js';
import { extractAddress, searchAddress } from './location.js';
import { voiceState, startListening, stopListening, setHandsFree, speak, stopSpeaking } from './voice.js';
import { aiState, refreshStatus } from './ai.js';
import { audioState, unlockAudio, beep, RING_SOUNDS, CASERNE_SOUNDS, previewRing, previewCaserne } from './audio.js';
import { evaluate } from './scoring.js';
import * as P from './progress.js';
import { SCENARIOS } from './data/scenarios.js';
import { VEHICLE_TYPES, STATUS, baseType, POSTES, posteServices, scenarioPostes, SERVICES } from './data/stations.js';
import { FACT_LABELS, ADVICE_LABELS } from './dialogue.js';
import { SOUND_LABELS } from './emotion.js';
import { pwa, initPWA, checkForUpdate, installApp, versionLabel } from './pwa.js';
import { isAdmin, enableAdmin, disableAdmin } from './admin.js';
import { TITLES } from './calendar.js';
import { getRegion, regionFor } from './region.js';
import { showCityPicker } from './citypicker.js';
import { initRadioUI, renderChannels } from './radioui.js';
import { restoreRoom } from './radiohost.js';
import { tuned, hears } from './channels.js';
import { chatter, chatterTick } from './radiotalk.js';
import './tactical.js'; // trafic tactique sur les canaux d'intervention

const selected = new Set();
const evaluations = {}; // callId -> résultat
const evalQueue = [];

// =====================================================================
// Démarrage
// =====================================================================
async function boot() {
  // mises à jour vérifiées dès l'écran de connexion (sinon un téléphone déconnecté garde l'ancienne version)
  initPWA({ isBusy: () => G.calls.some((c) => !c.closedAt) || G.vehicles.some((v) => !['dispo', 'indispo', 'selection'].includes(v.status)) });
  // 1. on se connecte ; 2. le compte retrouve sa progression et sa ville ; 3. on choisit une ville seulement s'il n'en a pas
  const acc = await ensureLogin();
  if (cloudEnabled() && cloudLinked(acc)) await pull(acc); // progression et ville choisies sur un autre appareil
  const reg = await regionFor(acc);
  if (reg === 'reload') { location.reload(); return; }
  if (reg !== 'ok') { showCityPicker(reg || {}); return; }
  $('#cityLabel').textContent = `CTA-CODIS · secteur de ${getRegion().city.nom}`;
  M.initMap();
  initWorld();
  M.drawStations();
  initMapScreen(); // carte sur un 2e écran (fenêtre à part) + tableau des unités
  await P.loadProfile(acc);
  R.setUI({ showModal, hideModal }); await R.init(); // récompenses (roue, colis, série, examens…)
  document.body.classList.add(`season-${currentSeason()}`);
  if (cloudEnabled() && cloudLinked(acc)) push(acc); // et inversement
  ensureCode(acc).then((c) => c && showCode(c, { intro: 'Nouveau : votre compte a maintenant un code de secours. Notez-le : il sert à choisir un nouveau mot de passe si vous oubliez le vôtre.' }));
  bus.on('cloud:retry', () => { if (account && cloudLinked(account)) push(account); });
  applyPurchases(); // engins achetés lors des parties précédentes
  renderMoney();
  applySettings();
  renderProfile();
  fillTypeFilter();
  renderFleet(); renderStations();
  bindUI();
  initRadioUI({ showModal, hideModal, renderRadio }); restoreRoom();
  renderChips();
  renderInfo();
  if (isMobile()) $('#infoStrip').open = false; // téléphone : la conversation garde la place, les infos s'ouvrent d'un appui
  startClock();
  setInterval(uiSecond, 1000);
  await refreshStatus(true);
  await checkInstalled();
  if (neuralReady()) setTimeout(() => warmUp(), 1500); // charge la voix à l'avance
  renderIndicators();
  if (!aiState.online) { M.useOffline(); toast('Mode hors ligne : fond de carte simplifié et répertoire d\'adresses intégré.', 'warn', 6000); }
  showStart();
  // didacticiel : proposé aux nouveaux comptes ; après une mise à jour, visite des nouveautés (toujours possible de passer)
  let isNew = false; try { isNew = !P.profile?.xp && !(await P.listMissions())?.length; } catch { /* rien */ }
  setTimeout(async () => { const version = pwa.version || await fetch('version.json', { cache: 'no-store' }).then((r) => r.json()).then((v) => v.version).catch(() => '0'); offerTutorial({ accountId: acc?.id, version, isNew }); }, 900);
}

// Les navigateurs ralentissent les minuteries d'un onglet caché (jusqu'à une par minute) : les engins ne partaient plus.
// Un petit « travailleur » garde le rythme, même quand on ne regarde que la radio du téléphone.
function startClock() {
  setInterval(tick, 250);
  try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 500)'], { type: 'text/javascript' }))); w.onmessage = () => { if (document.hidden) tick(); }; } catch { /* minuterie simple */ }
}

function applySettings() {
  const s = P.profile.settings;
  sim.speed = s.speed || 6;
  voiceState.ttsEnabled = s.tts !== false;
  aiState.enabled = s.ai !== false;
  audioState.volume = s.volume ?? 0.5;
  audioState.ringSound = RING_SOUNDS[s.ringSound] ? s.ringSound : 'console';
  audioState.caserneSound = CASERNE_SOUNDS[s.caserneSound] ? s.caserneSound : 'alarme';
  neural.enabled = s.neural !== false;
  // sur ordinateur, c'est à l'opérateur de remplir la fiche (seule l'adresse se remplit toute seule) ; sur téléphone, tout se remplit.
  // La version 3.5 avait mis « tout » d'office sur ordinateur : on remet « adresse seulement » une fois.
  const phone = window.matchMedia('(max-width: 900px)').matches;
  if (!s.fillAuto3) { if (!phone && s.fillMode === 'tout') s.fillMode = 'adresse'; s.fillAuto3 = true; }
  autoFillState.mode = FILL_MODES[s.fillMode] ? s.fillMode : (s.autoFill === false ? 'rien' : phone ? 'tout' : 'adresse');
  autoFillState.enabled = autoFillState.mode !== 'rien';
  G.patience = autoFillState.mode === 'tout' ? 1 : 1.8;
  radioVoice.enabled = s.radioVoice === true; // la voix radio s'active dans les réglages (bouton « Voix radio »)
  caserne.enabled = s.caserneVoice !== false;
  chatter.enabled = s.radioChat !== false;
  setPace(R.dayPace() || s.pace || 'normal'); // la roue peut imposer une garde tranquille ou de folie
  G.mixCalls = s.mixCalls !== false;
  updateRadioVoiceBtn();
  setPoste(s.poste || '112');
}

function setPoste(p) {
  G.poste = POSTES[p] ? p : '112';
  const b = $('#posteBadge');
  if (b) b.textContent = `POSTE ${G.poste}`;
  if (G.stations.length) { clearSelection(); renderStations(); }
}

// =====================================================================
// Indicateurs / profil / horloge
// =====================================================================
function renderIndicators() {
  const set = (id, state, title) => { const e = $(id); e.className = `ind ${state}`; e.title = title; };
  set('#indAI', aiState.ollama && aiState.enabled ? 'on' : 'mid', aiState.ollama ? `IA locale Ollama active (${aiState.models.join(', ')})` : 'Moteur de dialogue intégré (Ollama non détecté)');
  set('#indNet', aiState.online ? 'on' : 'off', aiState.online ? 'Internet disponible (API Adresse, cartes, itinéraires)' : 'Hors ligne : adresses et itinéraires simplifiés');
  set('#indMic', voiceState.sttSupported ? (voiceState.listening ? 'on' : 'mid') : 'off', voiceState.sttSupported ? 'Reconnaissance vocale disponible' : 'Reconnaissance vocale non disponible dans ce navigateur : utilisez le clavier');
  set('#indTTS', voiceState.ttsEnabled ? (aiState.piper || neuralReady() ? 'on' : 'mid') : 'off', voiceState.ttsEnabled ? (neuralReady() ? 'Voix ultra-réalistes (neuronales, sur l\'appareil)' : aiState.piper ? 'Voix Piper (locale)' : `Voix du système (${voiceState.voices.length} voix françaises)`) : 'Synthèse vocale désactivée');
}

function renderProfile() {
  const p = P.profile, g = P.grade(), n = P.nextGrade();
  $('#opName').textContent = `${p.name}${p.title && TITLES[p.title] ? ` · ${TITLES[p.title]}` : ''} — niv. ${P.level()}`; // titre du calendrier de présence
  $('#opGrade').textContent = `${g.nom} · ${p.xp} XP`;
  $('#xpFill').style.width = `${Math.round(((p.xp % 150) / 150) * 100)}%`; // progression du niveau
  renderRewardBadges();
  G.unlockedDifficulty = isAdmin() ? 3 : g.unlock; // mode administrateur : toutes les missions dès le début
}
bus.on('profile', renderProfile);
// Badges : saison, série « flamme », et point sur 🎁 quand la roue ou un colis attend
function renderRewardBadges() {
  if (!P.profile) return;
  const sea = SEASONS[currentSeason()], f = R.streakNow();
  $('#seasonBadge').textContent = `${sea.icon} ${sea.label}${G.night ? ' · 🌙 nuit' : ''}`;
  $('#flameBadge').textContent = `🔥 ${f}`;
  $('#flameBadge').title = `Série : ${f} jour(s) de garde d'affilée`;
  $('#rewardsDot').classList.toggle('hidden', !(R.canSpin() || P.profile.parcels > 0 || R.examStatus().ready));
}
bus.on('rewards', () => { renderRewardBadges(); renderCallerBar(); });
bus.on('night', (on) => { document.body.classList.toggle('night', on); renderRewardBadges(); });

// Budget et achats d'unités
function renderMoney() { /* boutique retirée (v2.7) */ }
function openShop() {
  showModal(el('div', {}, el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'), shopView(() => { renderFleet(); renderStations(); M.drawStations(); renderMoney(); })));
}
bus.on('money', renderMoney);
bus.on('profile', renderMoney);

// Bouton « 🔊 Voix radio » de la console radio
function updateRadioVoiceBtn() {
  const b = $('#btnRadioVoice');
  if (b) { b.textContent = radioVoice.enabled ? 'Voix : oui' : 'Voix : non'; b.classList.toggle('on', radioVoice.enabled); }
}
function toggleRadioVoice() {
  unlockAudio();
  radioVoice.enabled = !radioVoice.enabled;
  if (!radioVoice.enabled) stopRadioVoice();
  P.profile.settings.radioVoice = radioVoice.enabled; P.saveProfile();
  updateRadioVoiceBtn();
  toast(radioVoice.enabled ? 'Vous entendez maintenant les messages radio.' : 'Messages radio en silence (texte seulement).', 'ok');
}

// Bandeau d'appel entrant / double appel, avec « Couper la sonnerie »
let ringKey = '';
function renderRingBar() {
  const bar = $('#ringBar');
  const s = ringState();
  const key = `${s.ringing.map((c) => c.id).join(',')}|${s.inCall}|${s.muted}`;
  if (key === ringKey) return;
  ringKey = key;
  if (!s.ringing.length) { bar.classList.add('hidden'); return; }
  const n = s.ringing.length;
  bar.className = `ring-bar ${s.inCall ? 'incall' : ''}`;
  bar.replaceChildren(
    el('b', {}, s.inCall ? 'Double appel' : `${n > 1 ? `${n} appels entrants` : 'Appel entrant'}`, s.inCall ? el('span', { class: 'rb-long' }, n > 1 ? ` : ${n} appelants attendent` : ' : un autre appelant attend') : null),
    el('button', { class: 'btn sm ok', title: s.inCall ? 'L\'appel en cours est mis en attente' : '', onclick: () => doPickup(s.ringing[0].id) }, s.inCall ? 'Prendre l\'appel' : 'Décrocher'),
    s.muted ? el('span', { class: 'muted small' }, 'sonnerie coupée') : el('button', { class: 'btn sm', onclick: () => { muteRing(); renderRingBar(); } }, 'Couper la sonnerie'));
}
bus.on('ring:update', renderRingBar);
bus.on('call:update', renderRingBar);
bus.on('colleague:fiche', () => renderCallerBar());
bus.on('call:new', renderRingBar);

// Barre d'état du poste : voyants (ligne, micro, radio), prise de poste et compteurs
function renderStatusBar() {
  const line = $('#sbLine'); if (!line) return;
  const ringing = G.calls.some((c) => c.status === 'ringing');
  const act = G.calls.find((c) => c.status === 'active');
  const held = G.calls.filter((c) => c.status === 'hold').length;
  line.className = `lamp ${ringing ? 'alarm' : act ? 'on' : held ? 'warn' : ''}`;
  line.textContent = ringing ? 'APPEL ENTRANT' : act ? `EN LIGNE ${act.line ? `L${act.line}` : ''}` : held ? `${held} EN ATTENTE` : 'LIGNE LIBRE';
  const mic = $('#sbMic'); mic.className = `lamp ${voiceState.listening ? 'on' : ''}`; mic.textContent = voiceState.listening ? 'MICRO OUVERT' : 'MICRO FERMÉ';
  const unack = G.radio.filter((m) => !m.ack).length;
  const radio = $('#sbRadio'); radio.className = `lamp ${unack ? 'warn' : ''}`; radio.textContent = unack ? `RADIO · ${unack} À ACQUITTER` : 'RADIO';
  const svc = posteServices(G.poste);
  const mine = G.vehicles.filter((v) => svc.includes(G.stations.find((s) => s.id === v.station)?.service));
  const dispo = mine.filter((v) => v.status === 'dispo').length;
  const treated = G.calls.filter((c) => c.pickupAt).length;
  const inter = G.calls.filter((c) => c.engaged.length && !c.closedAt).length;
  const shift = G.startedAt ? fmtDuration((Date.now() - G.startedAt) / 1000) : '—';
  $('#sbShift').innerHTML = `Prise de poste <b>${G.startedAt ? new Date(G.startedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '--:--'}</b> (${shift}) · Appels <b>${treated}</b> · Interventions <b>${inter}</b> · Engins dispo <b>${dispo}/${mine.length}</b>`;
}

function uiSecond() {
  chatterTick();
  renderRingBar();
  renderStatusBar();
  $('#clock').textContent = new Date().toLocaleTimeString('fr-FR');
  // chronos des appels
  for (const c of G.calls) {
    const row = document.querySelector(`.call[data-id="${c.id}"] .timer`);
    if (row) row.textContent = callTimerText(c);
  }
  const c = activeCall();
  if (c?.pickupAt) $('#cbTimer').textContent = fmtDuration(((c.endAt || Date.now()) - c.pickupAt) / 1000);
  if (c) $('#stressFill').style.width = `${Math.round(c.stress)}%`;
  refreshDuration();
  renderInterventions();
  const open = G.calls.filter((x) => ['ringing', 'active', 'hold'].includes(x.status)).length;
  G.maxSim = Math.max(G.maxSim || 0, open);
}

// =====================================================================
// Appels
// =====================================================================
const ST_LABEL = { ringing: 'SONNE', active: 'EN LIGNE', hold: 'EN ATTENTE', ended: 'TERMINÉ', missed: 'PERDU', calling: 'APPEL SORTANT' };
function callTimerText(c) {
  if (c.status === 'ringing') return `⏱ ${fmtDuration((Date.now() - c.ringStart) / 1000)}`;
  if (c.status === 'hold') return `⏸ ${fmtDuration((Date.now() - c.holdAt) / 1000)}`;
  if (c.pickupAt) return fmtDuration(((c.endAt || Date.now()) - c.pickupAt) / 1000);
  return '';
}

function renderCalls() {
  updateBadges();
  const box = $('#callList');
  // les fiches terminées quittent la téléphonie (l'intervention reste dans l'onglet Interventions)
  const list = G.calls.filter((c) => (!c.closedAt && !c.ficheDone) || c.id === G.activeId).slice().reverse();
  $('#callCount').textContent = G.calls.filter((c) => !c.closedAt && !c.ficheDone).length;
  // n° de ligne téléphonique : la plus petite ligne libre quand l'appel arrive
  for (const c of G.calls.filter((x) => ['ringing', 'active', 'hold'].includes(x.status) && !x.line)) {
    const used = new Set(G.calls.filter((x) => x !== c && x.line && ['ringing', 'active', 'hold'].includes(x.status)).map((x) => x.line));
    c.line = 1; while (used.has(c.line)) c.line++;
  }
  box.innerHTML = '';
  if (!list.length) { box.append(el('div', { class: 'empty' }, G.mode ? 'En attente d\'appels…' : 'Aucun appel. Lancez une mission (bouton Missions).')); return; }
  for (const c of list) {
    const state = c.closedAt ? 'closed' : c.status;
    const btns = el('div', { class: 'btns' });
    if (c.status === 'ringing') btns.append(el('button', { class: 'btn ok sm', onclick: (e) => { e.stopPropagation(); doPickup(c.id); } }, 'Décrocher'));
    if (c.status === 'active') btns.append(el('button', { class: 'btn warn sm', onclick: (e) => { e.stopPropagation(); hold(c.id); } }, 'Attente'), el('button', { class: 'btn danger sm', onclick: (e) => { e.stopPropagation(); hangup(c.id); } }, 'Raccrocher'));
    if (c.status === 'hold') btns.append(el('button', { class: 'btn ok sm', onclick: (e) => { e.stopPropagation(); resume(c.id); autoMic(); } }, 'Reprendre'), el('button', { class: 'btn danger sm', onclick: (e) => { e.stopPropagation(); hangup(c.id); } }, 'Raccrocher'));
    if (canCallBack(c)) btns.append(el('button', { class: 'btn sm', title: 'Rappeler le requérant (l\'appel en cours sera mis en attente)', onclick: (e) => { e.stopPropagation(); doCallBack(c.id); } }, '📞 Rappeler'));
    if (c.status === 'calling') btns.append(el('button', { class: 'btn danger sm', onclick: (e) => { e.stopPropagation(); cancelCallBack(c.id); } }, 'Annuler le rappel'));
    if (c.status === 'ended' && !c.closedAt && !c.engaged.length) btns.append(el('button', { class: 'btn sm', title: 'Clôturer sans engagement', onclick: (e) => { e.stopPropagation(); close(c, 'sans suite'); } }, 'Clôturer'));
    const who = c.pickupAt ? `${c.caller.prenom} ${c.caller.nom}` : 'Appelant inconnu';
    box.append(el('div', { class: `call ${state} ${c.id === G.activeId ? 'sel' : ''}`, dataset: { id: c.id }, onclick: () => { select(c.id); } },
      el('span', { class: 'num' }, c.line ? el('span', { class: 'line' }, `L${c.line}`) : null, c.caller.phone), el('span', { class: 'st' }, c.closedAt ? 'CLÔTURÉ' : ST_LABEL[c.status]),
      el('div', { class: 'meta' }, el('span', {}, `${who} · ${c.num}`), el('span', { class: 'timer' }, callTimerText(c))),
      el('div', { class: 'meta' }, el('span', {}, c.ticket.motif || (c.pickupAt ? c.phase : '—')), el('span', {}, c.linkedCall ? `🔗 affaire ${c.linkedCall.num.slice(-3)}` : c.linked?.length ? `🔗 ${c.linked.length + 1} appels` : c.engaged.length ? `${c.engaged.length} engin${c.engaged.length > 1 ? 's' : ''}` : '')),
      btns.childNodes.length ? btns : null));
  }
}

function renderCallerBar() {
  const c = activeCall();
  const bar = $('#callerBar');
  if (!c || !c.pickupAt) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  $('#cbName').textContent = c.ticket.nom || 'Appelant';
  $('#cbPhone').textContent = c.caller.phone;
  $('#cbProfile').textContent = `${c.caller.profileLabel} · ${ST_LABEL[c.status] || ''}${c.closedAt ? ' · clôturé' : ''}`;
  $('#btnHold').textContent = c.status === 'hold' ? 'Reprendre' : 'Attente';
  $('#btnHold').disabled = !['active', 'hold'].includes(c.status);
  $('#btnHangup').disabled = !['active', 'hold', 'calling'].includes(c.status);
  $('#btnHangup').textContent = c.status === 'calling' ? 'Annuler le rappel' : 'Raccrocher';
  $('#btnRecall').classList.toggle('hidden', !canCallBack(c));
  // plusieurs appels pour le même événement : on rattache celui-ci à l'affaire déjà ouverte
  const lkBox = $('#cbLink'), lkOk = canLink(c), lkList = lkOk ? linkTargets(c) : [], lkKey = lkOk ? `${c.id}|${lkList.map((x) => x.id).join(',')}` : '';
  lkBox.classList.toggle('hidden', !lkOk);
  if (lkBox.dataset.k !== lkKey) {
    lkBox.dataset.k = lkKey; lkBox.innerHTML = '';
    lkBox.append(...lkList.slice(0, 3).map((m) => el('button', { type: 'button', class: 'btn sm', title: `Même événement que l'affaire ${m.num} (${m.ticket.motif || m.tpl.titre}, ${m.location?.label || m.ticket.adresse || 'adresse à valider'}) : une seule fiche, pas de moyens en double`,
      onclick: () => { if (linkCall(c.id, m.id)) renderTicket(activeCall()); } }, `🔗 Rattacher à l'affaire ${m.num.slice(-3)}${m.ticket.motif ? ` · ${m.ticket.motif}` : ''}`)));
  }
  // fiches prises par un collègue pendant que l'on était en ligne : on les ajoute à la bonne affaire
  const coBox = $('#cbColl'), coOk = canAddColleague(c), coList = coOk ? colleagueFiches().filter((x) => x.told && !x.linkedTo) : [], coKey = coOk ? `${c.id}|${coList.map((x) => x.id).join(',')}|${coBox.dataset.open || ''}` : '';
  coBox.classList.toggle('hidden', !coOk);
  if (coBox.dataset.k !== coKey) {
    coBox.dataset.k = coKey; coBox.innerHTML = '';
    if (coBox.dataset.open !== c.id) coBox.append(el('button', { type: 'button', class: 'btn sm', onclick: () => { coBox.dataset.open = c.id; renderCallerBar(); renderTicket(activeCall()); } }, `➕ Ajouter la fiche d'un collègue (${coList.length})`));
    else coBox.append(...coList.slice(-4).map((x) => el('button', { type: 'button', class: 'btn sm', title: `${x.by} · ${x.nom} (${x.tel}) : ${x.infos.join(' ')}`,
      onclick: () => { coBox.dataset.open = ''; if (addColleagueFiche(c.id, x.id)) renderCallerBar(); renderTicket(activeCall()); } }, `➕ Fiche ${x.num.slice(-3)} de ${x.by} · ${x.motif}`)),
      el('button', { type: 'button', class: 'btn sm ghost', onclick: () => { coBox.dataset.open = ''; renderCallerBar(); renderTicket(activeCall()); } }, 'Annuler'));
  }
  // postes 15, 17, 18 : l'appel n'est pas pour nous -> on le transfère au bon centre
  const trBox = $('#cbTransfer'), trOk = canTransfer(c), trKey = trOk ? `${c.id}|${c.status}` : '';
  trBox.classList.toggle('hidden', !trOk);
  if (trBox.dataset.k !== trKey) {
    trBox.dataset.k = trKey; trBox.innerHTML = '';
    if (trOk) trBox.append(...transferTargets(c).map((to) => el('button', { type: 'button', class: 'btn warn sm', title: `Transférer l'appel au ${to} (${SERVICES[{ 18: 'pompiers', 17: 'police', 15: 'samu' }[to]].label})`, onclick: () => transfer(c.id, to) },
      `↪ Transférer au ${to}`)));
  }
  const live = ['active', 'hold'].includes(c.status) && !c.closedAt, bag = P.profile?.items || {};
  $('#btnJoker').classList.toggle('hidden', !live || !bag.joker);
  $('#btnJoker').textContent = `💡 Joker (${bag.joker || 0})`;
  $('#btnExpress').classList.toggle('hidden', !live || !bag.express || !!c.express);
  $('#btnExpress').textContent = `🚒 Express (${bag.express || 0})`;
  $('#stressFill').style.width = `${Math.round(c.stress)}%`;
}

function renderTranscript() {
  const c = activeCall();
  const box = $('#transcript');
  box.innerHTML = '';
  if (!c || !c.transcript.length) { box.append(el('div', { class: 'empty big', html: c ? 'Appel en attente de décroché.<br><small>Cliquez sur « Décrocher » dans la colonne de gauche.</small>' : 'Décrochez un appel entrant pour commencer.<br><small>Parlez dans le micro ou tapez vos questions.</small>' })); return; }
  for (const m of c.transcript) box.append(msgEl(m));
  if (c.bilan) box.append(bilanCard(c));
  box.scrollTop = box.scrollHeight;
}
function msgEl(m) {
  if (m.who === 'sys') return el('div', { class: 'msg sys' }, `${fmtTime(m.t)} — ${m.text}`);
  // bruits de l'appelant (soupir, sanglot…) affichés en italique avant la réplique
  const nv = (m.sounds || []).map((s) => SOUND_LABELS[s.replace(/[[\]]/g, '')]).filter(Boolean);
  return el('div', { class: `msg ${m.who} ${m.evt ? 'evt' : ''}` }, el('small', {}, `${m.who === 'op' ? 'Opérateur' : 'Appelant'} · ${fmtTime(m.t)}`),
    nv.length ? el('i', { class: 'nv' }, `(${[...new Set(nv)].join(', ')}) `) : '', m.text);
}

// Bilan de l'appel : affiché à la fin de la conversation, transmissible en un clic
function bilanCard(c) {
  const b = c.bilan;
  const targets = bilanTargets(c, partnerServices(c.ticket, c.poste));
  const label = (id) => targets.find((x) => x.id === id)?.label.replace(/^\S+\s/, '') || id;
  const send = (id) => {
    if (transmitBilan(c, id, fleet.radio)) {
      addLine(c, 'sys', `📤 Bilan transmis ${label(id).replace(/^Aux?/, (m) => m.toLowerCase())}.`);
      toast('Bilan transmis.', 'ok');
      renderTranscript();
    }
  };
  return el('div', { class: 'msg sys bilan-card' },
    el('div', {}, el('b', {}, '📋 Bilan de l\'appel enregistré'), el('small', { class: 'muted' }, ` à ${fmtTime(b.at)}`)),
    el('pre', { class: 'bilan' }, b.text),
    el('div', { class: 'bilan-targets' },
      ...targets.map((x) => (b.sentTo.includes(x.id)
        ? el('span', { class: 'tag ok' }, `✔ Transmis ${x.label.replace(/^\S+\s/, '').toLowerCase()}`)
        : el('button', { class: 'btn sm primary', onclick: () => send(x.id) }, `📤 Transmettre ${x.label.replace(/^(\S+)\s/, '$1 ').replace(' Au', ' au').replace(' Aux', ' aux')}`))),
      el('button', { class: 'btn sm', onclick: () => { makeBilan(c); renderTranscript(); } }, '🔄 Mettre à jour'),
      el('button', { class: 'btn sm ghost', onclick: () => { navigator.clipboard?.writeText(b.text).then(() => toast('Bilan copié.', 'ok'), () => toast('Copie impossible sur cet appareil.', 'warn')); } }, '📋 Copier')),
    targets.length ? null : el('div', { class: 'small muted' }, 'Aucun destinataire pour l\'instant : engagez des moyens ou informez un service partenaire, puis transmettez le bilan.'));
}
bus.on('call:bilan', (c) => {
  if (c.id === G.activeId) renderTranscript();
  notify({ kind: 'ok', text: `📋 Bilan de l'affaire ${c.num} enregistré${c.engaged.length || c.informed?.size ? ' — pensez à le transmettre' : ''}.` });
});

function refreshAll() { renderCalls(); renderCallerBar(); renderTranscript(); renderTicket(activeCall()); renderLocExtract(); renderLocConfirmed(); renderGeo(); renderInfoStrip(); renderRadio(); renderInfo(); highlightIncident(); renderFleet(); }

bus.on('call:new', () => { renderCalls(); if (!activeCall()) { select(G.calls[G.calls.length - 1].id); } });
bus.on('call:update', (c) => { renderCalls(); if (c.id === G.activeId) { renderCallerBar(); refreshFicheMeta(c); } M.setIncident(c, c.id === G.activeId); autoNewFiche(c); });

// Fiche neuve : une fois la communication raccrochée ET la fiche transmise (moyens engagés ou service informé),
// la fiche se vide toute seule ; le bouton « Fiche terminée » le fait à la main (ex. : appel sans engagement).
// L'intervention, elle, continue (onglet Interventions) et reste consultable.
function newFiche(c, manual = false) {
  if (!c || c.ficheDone) return;
  c.ficheDone = true;
  addLine(c, 'sys', manual ? 'Fiche terminée par l\'opérateur.' : 'Fiche transmise : nouvelle fiche ouverte.');
  if (G.activeId === c.id) {
    const next = G.calls.find((x) => x.id !== c.id && !x.closedAt && ['active', 'hold', 'ringing'].includes(x.status));
    select(next ? next.id : null);
  }
  toast(`Fiche ${c.num} transmise — nouvelle fiche prête.`, 'ok');
}
function autoNewFiche(c) {
  if (c.ficheDone || c.status !== 'ended' || G.activeId !== c.id) return;
  if (!c.engaged.length && !c.informed?.size) return;
  if (c._ficheT) return; // déjà programmé
  // on laisse le temps de finir et de transmettre la fiche (2 min) ; tant que l'opérateur écrit dedans, on attend encore
  const later = () => { c._ficheT = setTimeout(() => { if (c.ficheDone || c.status !== 'ended' || G.activeId !== c.id) return; if (document.activeElement?.closest?.('#ticket')) later(); else newFiche(c); }, 120000); };
  later();
}
bus.on('fiche:done', (c) => newFiche(c, true));
// Transmission de la fiche aux engins en route (bouton de la fiche ou de l'onglet Interventions)
function sendFiche(c) {
  unlockAudio();
  const r = fleet.transmitFiche(c);
  if (!r.units.length) { toast('Aucun engin en route ou sur place pour cette affaire.', 'warn'); return; }
  addLine(c, 'sys', `📻 Fiche transmise à ${r.units.map((v) => v.id).join(', ')} (${r.lines.length} informations).`);
  toast(`Fiche transmise à ${r.units.map((v) => v.id).join(', ')}.`, 'ok');
  if (c.id === G.activeId) refreshFicheMeta(c);
  renderInterventions();
}
bus.on('fiche:transmit', sendFiche);
bus.on('call:select', () => refreshAll());
bus.on('call:line', ({ call, m }) => {
  if (call.id !== G.activeId) { if (m.who === 'caller') renderCalls(); return; }
  const box = $('#transcript');
  if (box.querySelector('.empty')) box.innerHTML = '';
  box.append(msgEl(m));
  box.scrollTop = box.scrollHeight;
  if (m.who === 'caller') renderLocExtract();
});
bus.on('call:typing', ({ call, on }) => { if (call.id === G.activeId) $('#typing').classList.toggle('hidden', !on); });
bus.on('call:location', (c) => { M.setIncident(c, true); M.clearCandidates(); renderTicket(c); renderLocConfirmed(); renderFleet(); });
bus.on('call:closed', onClosed);
bus.on('call:closed', () => renderRenfortBar());
bus.on('ticket:change', (c) => { if (c.id === G.activeId) { renderCallerBar(); renderCalls(); } });
// nature proposée toute seule : la fiche se redessine (type de fiche, rubriques) sauf si l'opérateur est en train d'y écrire
bus.on('ticket:nature', (c) => { const a = activeCall(); if (a && (a === c || a.linkedCall === c) && !document.activeElement?.closest?.('#ticket')) renderTicket(a); });

// =====================================================================
// Saisie opérateur, micro
// =====================================================================
function send(text) {
  const c = activeCall();
  if (!c) { toast('Aucun appel sélectionné.', 'warn'); return; }
  if (c.status === 'hold') { toast('Cet appel est en attente : reprenez-le d\'abord.', 'warn'); return; }
  if (c.status !== 'active') { toast('La communication n\'est pas en cours.', 'warn'); return; }
  operatorSays(text);
}

const QUESTIONS = ['Que se passe-t-il ?', 'Quelle est l\'adresse exacte ?', 'Dans quelle commune ?', 'Quel est le code postal ?', 'Quel étage, quel digicode ?', 'Que voyez-vous autour de vous ?',
  'Combien de victimes ?', 'Est-ce qu\'il est conscient ?', 'Est-ce qu\'il respire ?', 'Quel âge a la victime ?', 'Votre nom et votre numéro de téléphone ?'];
const ADVICES = ['Calmez-vous, je suis là pour vous aider.', 'Les secours sont en route.', 'Restez en ligne.', 'Éloignez-vous, mettez-vous en sécurité.', 'Ne le bougez pas.'];
function renderChips() {
  const box = $('#chips');
  box.innerHTML = '';
  if (P.profile.settings.chips === false) return;
  for (const q of QUESTIONS) box.append(el('span', { class: 'chip', onclick: () => send(q) }, q));
  for (const a of ADVICES) box.append(el('span', { class: 'chip adv', onclick: () => send(a) }, a));
}

// Micro permanent : un clic coupe, un clic réactive. Il se rallume tout seul à chaque appel décroché.
function toggleMic() {
  unlockAudio();
  if (!voiceState.sttSupported) { toast('La reconnaissance vocale n\'est pas disponible dans ce navigateur. Utilisez Edge ou Chrome, ou le clavier.', 'warn', 6000); return; }
  if (voiceState.wanted) { stopListening(); toast('Micro coupé. Cliquez sur 🎙 pour le réactiver.', 'warn', 2500); }
  else startListening();
  updateMicUI();
}
function autoMic() {
  if (voiceState.sttSupported && P.profile.settings.micAuto !== false && !voiceState.wanted) startListening();
  updateMicUI();
}
function updateMicUI() {
  const b = $('#btnMic');
  const on = voiceState.wanted;
  b.classList.toggle('on', on && voiceState.listening);
  b.classList.toggle('muted', !on);
  b.textContent = on ? '🎙' : '🔇';
  b.title = on ? 'Micro ouvert en permanence — cliquez pour le couper (F2)' : 'Micro coupé — cliquez pour le réactiver (F2)';
  if (voiceState.sttSupported) $('#voiceHint').textContent = on ? '🎙 Micro ouvert : parlez normalement, la phrase est envoyée quand vous faites une pause. Cliquez sur 🎙 pour couper.' : '🔇 Micro coupé. Cliquez sur le bouton pour le réactiver, ou tapez au clavier.';
  renderIndicators();
}
bus.on('stt:state', updateMicUI);
bus.on('stt:interim', (t) => { if (t) $('#opInput').value = t; });
bus.on('stt:final', (t) => { $('#opInput').value = ''; send(t); });
bus.on('stt:bargein', () => { $('#voiceHint').textContent = '✋ Vous avez interrompu l\'appelant.'; });
bus.on('stt:error', (e) => {
  const msg = { 'not-allowed': 'Accès au micro refusé : autorisez-le dans le navigateur.', 'no-speech': 'Aucune parole détectée.', network: 'La reconnaissance vocale du navigateur nécessite Internet. Utilisez le clavier.', 'audio-capture': 'Aucun micro détecté.' }[e];
  if (e === 'no-speech' || e === 'aborted') return; // silences normaux en écoute continue
  if (e === 'not-allowed' && !window.isSecureContext) {
    toast('Sur téléphone, le navigateur bloque le micro de la page (connexion non sécurisée). Utilisez le micro de dictée de votre clavier (🎤 sur le clavier) : ça marche pareil.', 'warn', 9000);
    updateMicUI(); return;
  }
  if (msg) toast(msg, 'warn', 6000);
  updateMicUI();
});

// =====================================================================
// Navigation téléphone
// =====================================================================
setTourView((v) => setView(v)); // didacticiel sur téléphone : il ouvre le bon onglet
function setView(v) {
  document.body.dataset.view = v;
  $$('#mnav button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  if (v === 'radio') $('#mbRadio').classList.add('hidden');
  setTimeout(() => M.refreshSize(), 60);
}
const isMobile = () => window.matchMedia('(max-width: 900px)').matches;
function updateBadges() {
  $('#mbAppels').classList.toggle('hidden', !G.calls.some((c) => c.status === 'ringing'));
}
bus.on('goto-loc', () => { if (isMobile()) setView('conv'); document.querySelector('[data-tab="loc"]').click(); });
bus.on('radio', (m) => { if (!['causerie', 'tactique'].includes(m.kind) && isMobile() && document.body.dataset.view !== 'radio') $('#mbRadio').classList.remove('hidden'); });
// Réglages → Compte : état de la synchronisation en ligne
const CLOUD_TXT = { ok: '☁️ Synchronisé en ligne', sync: '☁️ Synchronisation…', offline: '☁️ Hors ligne : la synchro se fera au retour d\'Internet', error: '☁️ Problème de synchronisation', off: '☁️ En ligne' };
function cloudRow() {
  if (!cloudEnabled() || !account) return null;
  const row = el('div', { class: 'form-row cloud-row' });
  const draw = (msg = '') => {
    if (cloudLinked(account)) {
      const when = cloudState.at ? ` (${new Date(cloudState.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})` : '';
      row.replaceChildren(el('label', {}, CLOUD_TXT[cloudState.status] + (cloudState.status === 'ok' ? when : '')),
        el('span', { class: 'muted small' }, cloudState.status === 'error' ? cloudState.msg : `Connectez-vous avec le pseudo « ${account.name} » sur un autre appareil : même compte, même progression.`),
        el('button', { class: 'btn sm', onclick: async () => { await push(account); draw(); } }, 'Synchroniser maintenant'),
        el('button', { class: 'btn sm', title: 'Crée un nouveau code de secours (l\'ancien ne marchera plus)', onclick: async () => {
          if (!confirm('Créer un nouveau code de secours ? L\'ancien ne marchera plus.')) return;
          try { await showCode(await renewCode(), { title: '🔑 Votre nouveau code de secours' }); } catch (e) { draw(e.message); }
        } }, '🔑 Nouveau code de secours'), msg ? el('div', { class: 'warn-txt small' }, msg) : null);
    } else {
      row.replaceChildren(el('label', {}, '☁️ Ce compte n\'est pas encore en ligne'),
        el('span', { class: 'muted small' }, 'Reconnectez-vous (Se déconnecter, puis se connecter) pour le mettre en ligne et le retrouver sur vos autres appareils.'),
        el('button', { class: 'btn sm primary', onclick: () => logout() }, 'Se reconnecter'));
    }  };  draw();
  return row;
}
function doCallBack(id) { unlockAudio(); if (callBack(id)) { autoMic(); if (isMobile()) setView('conv'); toast('Rappel en cours… l\'appel précédent est en attente.', 'ok'); } }
function doPickup(id) { unlockAudio(); pickup(id); autoMic(); if (isMobile()) setView('conv'); }

// =====================================================================
// Localisation
// =====================================================================
function renderLocExtract() {
  const c = activeCall();
  const box = $('#locExtract');
  if (!c) { box.textContent = '—'; return; }
  const ex = extractAddress(c.transcript.filter((m) => m.who === 'caller').map((m) => m.text));
  c.extract = ex;
  const tags = [];
  if (ex.numero) tags.push(['N°', ex.numero]);
  if (ex.voie) tags.push(['Voie', ex.voie]);
  if (ex.commune) tags.push(['Commune', ex.commune]);
  if (ex.cp) tags.push(['CP', ex.cp]);
  if (ex.gps) tags.push(['GPS', ex.gps.map((x) => x.toFixed(5)).join(', ')]);
  box.innerHTML = '';
  if (!tags.length) { box.textContent = 'Aucun élément pour l\'instant. Demandez l\'adresse à l\'appelant.'; $('#locDot').classList.add('hidden'); return; }
  for (const [k, v] of tags) box.append(el('span', { class: 'tag' }, el('b', {}, k), v));
  const q = ex.gps ? ex.gps.map((x) => x.toFixed(5)).join(', ') : ex.query;
  box.append(el('button', { class: 'btn sm', style: 'margin-left:6px', onclick: () => { $('#locQuery').value = q; runSearch(q); } }, '↳ Rechercher ces éléments'));
  if (!c.location) $('#locDot').classList.remove('hidden');
  if (!$('#locQuery').value || $('#locQuery').dataset.auto === '1') { $('#locQuery').value = q; $('#locQuery').dataset.auto = '1'; }
}

async function runSearch(q) {
  const c = activeCall();
  q = (q || '').trim();
  if (!q) return;
  $('#locResults').innerHTML = '<div class="muted">Recherche…</div>';
  try {
    const r = await searchAddress(q);
    $('#locSource').textContent = `Source : ${r.source === 'api-adresse' ? 'API Adresse (data.gouv.fr)' : r.source === 'cache' ? 'API Adresse (cache local)' : r.source === 'gps' ? 'coordonnées GPS' : 'répertoire hors ligne'} — ${r.results.length} résultat(s)`;
    const box = $('#locResults');
    box.innerHTML = '';
    if (!r.results.length) { box.append(el('div', { class: 'muted' }, 'Aucune adresse trouvée dans votre secteur. Demandez une précision à l\'appelant (commune, numéro, repère, panneaux…).')); M.clearCandidates(); return; }
    const pick = (res) => {
      if (!c) return;
      confirmLocation(c, res);
      toast('Localisation validée et enregistrée dans la fiche.', 'ok');
    };
    r.results.forEach((res, i) => {
      const lo = res.score < 0.6;
      box.append(el('div', { class: `res ${i === 0 ? 'hl' : ''}` },
        el('div', {}, el('b', {}, `${i + 1}. ${res.label}`), el('br'), el('small', {}, `${res.type === 'street' ? 'Voie' : res.type === 'housenumber' ? 'Adresse précise' : res.type === 'gps' ? 'Point GPS' : res.type || ''} · `, el('span', { class: `score ${lo ? 'lo' : ''}` }, `fiabilité ${Math.round((res.score || 0) * 100)} %`))),
        el('div', {}, el('button', { class: 'btn sm', onclick: () => M.focus([res.lat, res.lon], 17) }, '👁 Voir'), ' ', el('button', { class: 'btn ok sm', onclick: () => pick(res) }, '✔ Valider'))));
    });
    if (r.results.length > 1 && r.results[0].score - (r.results[1].score || 0) < 0.08) box.prepend(el('div', { class: 'small', style: 'color:var(--orange)' }, '⚠ Plusieurs résultats proches : demandez une précision à l\'appelant avant de valider.'));
    M.showCandidates(r.results, (res) => M.focus([res.lat, res.lon], 17));
  } catch (e) { $('#locResults').innerHTML = `<div class="muted">Erreur de recherche : ${esc(e.message)}</div>`; }
}

function renderLocConfirmed() {
  const c = activeCall();
  const box = $('#locConfirmed');
  if (!c?.location) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  $('#locDot').classList.add('hidden');
  box.innerHTML = `✔ <b>Localisation validée :</b> ${esc(c.location.label)}<br><small class="muted">GPS ${(+c.location.lat).toFixed(5)}, ${(+c.location.lon).toFixed(5)} — ${fmtTime(c.location.confirmedAt)}</small>`;
}

// Géolocalisation du téléphone (quand l'appelant ne sait pas donner l'adresse exacte)
function renderGeo() {
  const c = activeCall();
  const box = $('#geoBox');
  if (!box) return;
  box.innerHTML = '';
  if (!c || c.closedAt) { M.clearGeoloc(); return; }
  const g = c.geoloc;
  if (!g) {
    box.append(el('button', { class: 'btn', title: 'Demande la position du téléphone (GPS / Wi-Fi / antenne relais), comme la localisation automatique AML des vrais centres', onclick: () => locateCaller(c) }, '📡 Localiser le téléphone de l\'appelant'),
      el('span', { class: 'muted small' }, ' utile si l\'appelant ne connaît pas l\'adresse exacte'));
    M.clearGeoloc();
    return;
  }
  if (g.pending) { box.append(el('div', { class: 'geo-wait' }, '📡 Localisation du téléphone en cours… (quelques secondes)')); return; }
  const accTxt = g.acc >= 1000 ? `${(g.acc / 1000).toFixed(1)} km` : `${g.acc} m`;
  const q = `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`;
  box.append(el('div', { class: `geo-res ${g.acc > 300 ? 'lo' : ''}` },
    el('div', {}, el('b', {}, `📡 Téléphone localisé (${g.source})`), ` — précision ±${accTxt}`),
    el('div', { class: 'small muted' }, g.acc > 300
      ? 'Position très approximative (antenne relais) : servez-vous du cercle pour orienter vos questions (commune, repères, panneaux).'
      : 'L\'appelant se trouve dans le cercle bleu. Confirmez avec lui un repère ou l\'adresse la plus proche avant de valider.'),
    el('div', { class: 'vb-row' },
      el('button', { class: 'btn sm', onclick: () => M.showGeoloc(g) }, '👁 Voir sur la carte'),
      el('button', { class: 'btn sm primary', onclick: () => { $('#locQuery').value = q; $('#locQuery').dataset.auto = '0'; runSearch(q); } }, '🔎 Adresse la plus proche'))));
  M.showGeoloc(g, false);
}
bus.on('call:geoloc', (c) => { if (c.id === G.activeId) { renderGeo(); if (c.geoloc && !c.geoloc.pending) M.showGeoloc(c.geoloc); } });

// Clic sur la carte : proposer de localiser au point cliqué (via reverse geocoding)
bus.on('map:click', async (ll) => {
  const c = activeCall();
  if (!c || c.closedAt || $('[data-pane="loc"]').classList.contains('active') === false) return;
  const r = await api(`/api/geo/reverse?lat=${ll.lat}&lon=${ll.lng}`);
  if (!r.result) return;
  $('#locQuery').value = `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
  runSearch($('#locQuery').value);
});

// =====================================================================
// Moyens
// =====================================================================
function fillTypeFilter() {
  const s = $('#typeFilter');
  for (const t of Object.keys(VEHICLE_TYPES)) s.append(el('option', { value: t }, `${t} — ${VEHICLE_TYPES[t].label}`));
}

function statusEl(v) {
  const st = STATUS[v.status];
  const anim = ['route', 'transport', 'attente', 'retour', 'lieux', 'intervention'].includes(v.status);
  return el('span', { class: `stat ${anim ? 'anim' : ''}` }, el('i', { style: `background:${st.color}` }), st.label + (v.eta && v.move ? ` · ${fmtDuration((v.eta - Date.now()) / 1000)}` : ''));
}

function renderFleet() {
  const box = $('#fleetList');
  const c = activeCall();
  const target = c?.location ? [c.location.lat, c.location.lon] : null;
  const tf = $('#typeFilter').value, only = $('#onlyDispo').checked;
  box.innerHTML = '';
  const stations = G.stations.slice();
  if (target) stations.sort((a, b) => haversine([a.lat, a.lon], target) - haversine([b.lat, b.lon], target));
  const svc = posteServices(G.poste);
  for (const s of stations) {
    if (!svc.includes(s.service)) continue;
    const vs = s.vehicleIds.map(fleet.vehicle).filter((v) => (!tf || v.type === tf || baseType(v.type) === tf) && (!only || ['dispo', 'selection'].includes(v.status)));
    if (!vs.length) continue;
    const dist = target ? ` · ${fmtDist(haversine([s.lat, s.lon], target))}` : '';
    const g = el('div', { class: 'st-group' }, el('h5', {}, el('span', {}, s.nom.replace(' (fictif)', '')), el('span', { class: 'muted' }, `${vs.filter((v) => v.status === 'dispo' || v.status === 'selection').length}/${vs.length} dispo${dist}`)));
    for (const v of vs) {
      const can = ['dispo', 'selection'].includes(v.status);
      const row = el('div', { class: `veh ${selected.has(v.id) ? 'sel' : ''} ${can ? '' : 'locked'}`, title: `${VEHICLE_TYPES[v.type].label}\nÉquipage : ${v.crew.join(', ')}${v.indispoReason ? `\nIndisponible : ${v.indispoReason}` : ''}`,
        onclick: () => toggleSelect(v) },
      el('input', { type: 'checkbox', checked: selected.has(v.id) || null, disabled: !can || null, tabindex: -1 }),
      el('span', { class: 'id' }, v.id), statusEl(v),
      v.callId && !can ? el('button', { class: 'btn ghost sm', title: 'Voir l\'intervention', onclick: (e) => { e.stopPropagation(); select(v.callId); M.focus(v.pos, 14); } }, '↗') : el('span'));
      g.append(row);
    }
    box.append(g);
  }
  updateEngageBar();
}

function toggleSelect(v) {
  if (!['dispo', 'selection'].includes(v.status)) return;
  if (selected.has(v.id)) { selected.delete(v.id); v.status = 'dispo'; } else { selected.add(v.id); v.status = 'selection'; }
  renderFleet();
}
function clearSelection() { for (const id of selected) { const v = fleet.vehicle(id); if (v.status === 'selection') v.status = 'dispo'; } selected.clear(); renderFleet(); }

function updateEngageBar() {
  const c = activeCall();
  const n = selected.size;
  $('#selInfo').textContent = n ? `${n} sélectionné(s) : ${[...selected].join(', ')}` : (c?.location ? 'Sélectionnez les véhicules à engager, ou utilisez 🚨 Assistant.' : 'Pas encore d\'adresse validée : cliquez sur 🚨 Assistant, il vous guide.');
  $('#btnEngage').disabled = !n || !c || !c.location || !!c.closedAt;
  $('#btnEngage').textContent = `Engager${n ? ` (${n})` : ''}`;
}

bus.on('propose', ({ call, means }) => proposeMeans(call, means));
bus.on('inform', ({ call, svc }) => { informService(call, svc); if (call.id === G.activeId) renderTicket(call); });
function proposeMeans(call, means) {
  call ||= activeCall();
  if (!call) return;
  if (!call.location) { toast('Validez d\'abord la localisation : la proposition tient compte des distances.', 'warn'); return; }
  means ||= proposedMeans(call.ticket, call.poste);
  if (!Object.keys(means).length) { toast('Qualifiez l\'appel (motif) pour obtenir une proposition.', 'warn'); return; }
  clearSelection();
  const target = [call.location.lat, call.location.lon];
  const missing = [];
  for (const [type, n] of Object.entries(means)) {
    // ne propose pas ce qui est déjà engagé sur cet appel
    const already = call.engaged.filter((id) => { const t = fleet.vehicle(id).type; return t === type || baseType(t) === type; }).length;
    const cands = fleet.nearestAvailable(type, target).filter((x) => !selected.has(x.v.id));
    for (let i = 0; i < n - already; i++) { const x = cands[i]; if (x) { selected.add(x.v.id); x.v.status = 'selection'; } else missing.push(type); }
  }
  renderFleet();
  if (missing.length) toast(`Aucun ${[...new Set(missing)].join(', ')} disponible !`, 'err');
  else toast('Proposition prête : vérifiez puis cliquez sur « Engager ».', 'ok');
}

function doEngage() {
  const c = activeCall();
  if (!c) return;
  const ids = [...selected];
  if (engage(c, ids)) { selected.clear(); toast(`${ids.length} moyen(s) engagé(s) sur ${c.num}.`, 'ok'); }
  renderFleet(); renderCalls();
}

bus.on('vehicle:update', (v) => { M.updateVehicle(v); renderFleet(); renderStations(); });
bus.on('vehicle:move', (v) => M.updateVehicle(v));
bus.on('vehicle:route', (v) => { M.updateRoute(v); M.updateVehicle(v); });

function renderStations() {
  const box = $('#stationList');
  box.innerHTML = '';
  for (const s of G.stations) {
    if (!posteServices(G.poste).includes(s.service)) continue;
    const vs = s.vehicleIds.map(fleet.vehicle);
    const busy = vs.filter((v) => !['dispo', 'indispo', 'selection'].includes(v.status)).length;
    const color = s.statut === 'Saturé' ? 'var(--red)' : s.statut === 'Activité soutenue' ? 'var(--orange)' : 'var(--green)';
    box.append(el('div', { class: 'scard' },
      el('h5', {}, el('span', {}, s.nom), el('span', { style: `color:${color}` }, s.statut)),
      el('small', { class: 'muted' }, `${s.commune} · ${vs.length} véhicules · ${vs.filter((v) => v.status === 'dispo').length} disponibles · ${vs.reduce((a, v) => a + v.crew.length, 0)} sapeurs de garde`),
      el('div', { class: 'bar' }, el('i', { style: `width:${Math.round((busy / vs.length) * 100)}%` })),
      el('div', { class: 'vs', style: 'display:flex;flex-wrap:wrap;gap:4px' }, ...vs.map((v) => el('span', { class: 'vchip', style: `background:${STATUS[v.status].color}`, title: `${v.id} — ${STATUS[v.status].label}` }, v.type))),
      s.history.length ? el('div', { class: 'hist' }, ...s.history.slice(-4).reverse().map((h) => el('div', {}, `${fmtTime(h.t)} — ${h.text}`))) : null));
  }
}

function renderInterventions() {
  const box = $('#interList');
  const list = G.calls.filter((c) => c.engaged.length).slice().reverse();
  $('#interCount').textContent = list.filter((c) => !c.closedAt).length;
  if (!$('[data-pane="inter"]').classList.contains('active')) return;
  box.innerHTML = '';
  if (!list.length) { box.append(el('div', { class: 'empty' }, 'Aucune intervention en cours.')); return; }
  for (const c of list) {
    const done = c.phase === 'terminée' || !!c.closedAt;
    box.append(el('div', { class: `icard ${done ? 'done' : ''} ${c.id === G.activeId ? 'sel' : ''}`, onclick: () => { select(c.id); if (c.location) M.focus([c.location.lat, c.location.lon], 14); } },
      el('div', { style: 'display:flex;justify-content:space-between' }, el('b', {}, `${c.num} — ${c.ticket.motif || 'Non qualifié'}`), el('span', { class: 'muted' }, c.phase)),
      el('small', { class: 'muted' }, c.location?.label || ''),
      el('div', { class: 'vs' }, ...c.engaged.map((id) => { const v = fleet.vehicle(id); return el('span', { class: 'vchip', style: `background:${STATUS[v.status].color}`, title: STATUS[v.status].label }, `${v.id}${v.move && v.eta ? ' ' + fmtDuration((v.eta - Date.now()) / 1000) : ''}`); })),
      done ? null : el('div', { class: 'i-fiche' }, el('button', { class: 'btn sm', 'data-v3d': c.id, title: 'Voir l\'intervention en 3D : la situation sur place, puis les secours qui interviennent' }, '🎥 Voir en 3D')),
      canCallBack(c) ? el('div', { class: 'i-fiche' }, el('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); doCallBack(c.id); } }, '📞 Rappeler le requérant'), c.flags.wrongPlace && !c.flags.foundPlace ? el('span', { class: 'warn-txt small' }, ' lieu introuvable : vérifiez l\'adresse') : null) : null,
      !done && fleet.unitsToInform(c).length ? el('div', { class: 'i-fiche' }, el('button', { class: 'btn ok sm', onclick: (e) => { e.stopPropagation(); sendFiche(c); } }, c.ficheSent ? '📻 Renvoyer la fiche à jour' : '📻 Transmettre la fiche aux engins'), c.ficheSent ? el('span', { class: 'muted small' }, ` transmise à ${fmtTime(c.ficheSent.at)}`) : null) : null,
      ...c.renforts.filter((r) => !r.decision).map((r) => el('div', { class: 'rf-inline' }, el('span', {}, `Renfort demandé : ${Object.entries(r.types).map(([t, n]) => `${n} ${t}`).join(', ')}`), renfortButtons(c, r)))));
  }
}

// Vue 3D de l'intervention (chargée seulement à la demande : Three.js n'est téléchargé qu'au premier clic)
let v3dOpen = null;
async function open3dFor(id) {
  unlockAudio();
  const c0 = G.calls.find((x) => x.id === id);
  if (!c0 || c0.closedAt || c0.phase === 'terminée') { toast('Cette intervention est terminée : il n\'y a plus rien à voir en 3D.', 'warn'); return; }
  try {
    const m = await import('./scene3d/viewer.js');
    v3dOpen?.close?.();
    v3dOpen = m.open3d({ getCall: () => G.calls.find((x) => x.id === id), vehicle: fleet.vehicle, STATUS, fmt: fmtDuration, radioLog: () => G.radio.slice(-40) });
  } catch (e) { console.error(e); toast('La vue 3D ne peut pas s\'ouvrir sur cet appareil (3D non prise en charge par le navigateur).', 'err', 6000); }
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-v3d]'); if (b) { e.stopPropagation(); open3dFor(b.dataset.v3d); } }, true); // capture : marche aussi dans les bulles de la carte
function highlightIncident() { for (const c of G.calls) if (c.location) M.setIncident(c, c.id === G.activeId); }

// =====================================================================
// Radio et notifications
// =====================================================================
// Demande de renfort : l'opérateur accorde (les engins les plus proches partent) ou refuse
function renfortOf(m) {
  const c = G.calls.find((x) => x.id === m.callId);
  return c && m.renfortId ? { c, r: c.renforts.find((x) => x.id === m.renfortId) } : null;
}
function renfortButtons(c, r) {
  if (r.decision) return el('span', { class: `rf-dec ${r.decision}` }, r.decision === 'accepte' ? 'accordé' : 'refusé');
  return el('span', { class: 'rf-btns' },
    el('button', { class: 'btn sm ok', onclick: (e) => { e.stopPropagation(); answerRenfort(c, r, true); } }, 'Accorder'),
    el('button', { class: 'btn sm danger', onclick: (e) => { e.stopPropagation(); answerRenfort(c, r, false); } }, 'Refuser'));
}
function answerRenfort(c, r, accept) {
  unlockAudio();
  const sent = fleet.answerRenfort(c, r.id, accept);
  const msg = G.radio.find((m) => m.renfortId === r.id);
  if (msg) fleet.ackRadio(msg.id);
  if (accept) { toast(sent?.length ? `Renfort accordé : ${sent.join(', ')}` : 'Renfort accordé, mais aucun engin de ce type n\'est disponible.', sent?.length ? 'ok' : 'warn'); addLine(c, 'sys', `Renfort accordé${sent?.length ? ` : ${sent.join(', ')}` : ''}.`); }
  else { toast('Renfort refusé.', 'warn'); addLine(c, 'sys', 'Demande de renfort refusée.'); }
  renderRadio(); renderFleet(); renderRenfortBar();
}
function renderRenfortBar() {
  const bar = $('#renfortBar');
  const pending = G.calls.filter((c) => !c.closedAt).flatMap((c) => c.renforts.filter((r) => !r.decision).map((r) => ({ c, r })));
  if (!pending.length) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
  bar.classList.remove('hidden');
  bar.replaceChildren(el('div', { class: 'rf-title' }, `Demande${pending.length > 1 ? 's' : ''} de renfort`),
    ...pending.slice(-3).map(({ c, r }) => el('div', { class: 'rf-item' },
      el('div', { class: 'rf-head' }, el('b', { class: 'mono' }, r.from), el('span', { class: 'muted mono' }, ` ${c.num} · ${fmtTime(r.at)}`)),
      el('div', { class: 'rf-text' }, r.text),
      el('div', { class: 'rf-need' }, 'Demandé : ', el('b', {}, Object.entries(r.types).map(([t, n]) => `${n} ${t.replace('|', ' ou ')}`).join(', '))),
      renfortButtons(c, r))));
}
bus.on('renfort:update', () => { renderRenfortBar(); renderRadio(); });

function radioRow(m) {
  const rf = m.kind === 'renfort' ? renfortOf(m) : null;
  return el('div', { class: `rmsg ${m.kind} ${m.ack ? '' : 'unack'}`, dataset: { id: m.id } },
    el('span', { class: 'dim' }, fmtTime(m.t)), el('span', { class: 'who', title: m.from }, el('i', { class: 'chn', title: 'Canal' }, m.ch || 1), m.mine ? 'Vous' : m.from),
    el('span', { class: 'txt' }, `${m.callNum ? `[${m.callNum}] ` : ''}${m.text}`),
    rf?.r ? renfortButtons(rf.c, rf.r)
      : m.recall && canCallBack(callById(m.callId)) ? el('span', {}, el('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); if (!m.ack) fleet.ackRadio(m.id); doCallBack(m.callId); } }, '📞 Rappeler'), m.ack ? null : el('button', { class: 'btn sm ack', onclick: () => { fleet.ackRadio(m.id); } }, 'Reçu'))
      : m.ack ? el('span', { class: 'acked' }, ['alerte', 'cta', 'causerie', 'tactique'].includes(m.kind) || m.direct ? '' : 'reçu') : el('button', { class: 'btn sm ack', onclick: () => { fleet.ackRadio(m.id); } }, 'Reçu'));
}
function renderRadio() {
  const box = $('#radioLog');
  const only = $('#radioOnlyCall').checked;
  box.innerHTML = '';
  if (!only) box.append(...pastRadioRows());
  for (const m of G.radio) if ((!only || m.callId === G.activeId) && hears(tuned.pc, m)) box.append(radioRow(m));
  box.scrollTop = box.scrollHeight;
}
bus.on('radio', (m) => {
  if ($('#radioOnlyCall').checked && m.callId !== G.activeId) return;
  if (!hears(tuned.pc, m)) return;
  const box = $('#radioLog');
  box.append(radioRow(m));
  while (box.childElementCount > 300) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  renderCalls();
});
bus.on('radio:ack', (m) => { const r = document.querySelector(`.rmsg[data-id="${m.id}"]`); if (r) r.replaceWith(radioRow(m)); });

function notify({ kind = 'info', text }) {
  const box = $('#notifLog');
  box.append(el('div', { class: `nmsg ${kind}` }, `${fmtTime(Date.now())} ${text}`));
  box.scrollTop = box.scrollHeight;
  if (kind === 'warn' || kind === 'err') toast(text, kind);
}
bus.on('notify', notify);

// ---------- Archives : main courante et radio des parties précédentes ----------
const SESSION_T0 = Date.now();
const dayTime = (t) => `${new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${fmtTime(t)}`;
function showPastMainCourante() {
  const box = $('#notifLog'); if (!box || box.dataset.past) return; box.dataset.past = '1';
  const past = mainCourante().filter((e) => e.t < SESSION_T0).slice(-40); if (!past.length) return;
  const frag = document.createDocumentFragment();
  for (const e of past) frag.append(el('div', { class: `nmsg old ${e.kind}` }, `${dayTime(e.t)} ${e.text}`));
  frag.append(el('div', { class: 'sep-old' }, '— fin des parties précédentes · 📜 Historique pour tout voir —'));
  box.prepend(frag);
}
function pastRadioRows() {
  const past = radioHistory().filter((m) => m.t < SESSION_T0).slice(-30); if (!past.length) return [];
  return [...past.map((m) => el('div', { class: 'rmsg old' }, el('span', { class: 'who' }, `${dayTime(m.t)} ${m.mine ? 'CTA' : m.from}`), el('span', { class: 'txt' }, `${m.num ? `[${m.num}] ` : ''}${m.text}`))),
    el('div', { class: 'sep-old' }, '— radio des parties précédentes —')];
}
function openArchive(which) {
  const radio = which === 'radio';
  const list = radio ? radioHistory() : mainCourante();
  const q = el('input', { placeholder: 'Rechercher (numéro d\'affaire, engin, mot…)', class: 'arch-q' });
  const body = el('div', { class: 'arch-body' });
  const draw = () => {
    const s = q.value.trim().toLowerCase(); body.innerHTML = '';
    const items = list.filter((e) => !s || `${e.text} ${e.from || ''} ${e.num || ''}`.toLowerCase().includes(s));
    if (!items.length) { body.append(el('p', { class: 'dim' }, list.length ? 'Rien ne correspond à la recherche.' : 'Rien d\'enregistré pour l\'instant.')); return; }
    for (const g of byDay(items).reverse()) {
      body.append(el('h4', {}, g.day));
      for (const e of g.items) body.append(el('div', { class: radio ? 'rmsg' : `nmsg ${e.kind}` }, radio ? [el('span', { class: 'who' }, `${fmtTime(e.t)} ${e.mine ? 'CTA' : e.from}${e.ch ? ` · canal ${e.ch}` : ''}`), el('span', { class: 'txt' }, `${e.num ? `[${e.num}] ` : ''}${e.text}`)] : `${fmtTime(e.t)} ${e.text}`));
    }
  };
  q.addEventListener('input', draw); draw();
  showModal(el('div', { class: 'arch' },
    el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'),
    el('h2', {}, radio ? '📜 Historique radio' : '📜 Main courante'),
    el('p', { class: 'dim' }, radio ? `${list.length} message(s) gardés sur cet appareil, même après avoir quitté le jeu. Vous pouvez supprimer cet historique.`
      : `${list.length} ligne(s). La main courante ne peut pas être supprimée : chaque ligne s'efface toute seule au bout de 10 ans (durée de conservation administrative d'une main courante).`),
    q, body,
    radio ? el('button', { class: 'btn danger', onclick: () => { if (!confirm('Supprimer tout l\'historique radio ? Cette action est définitive.')) return; clearRadioHistory(); hideModal(); document.querySelectorAll('#radioLog .old, #radioLog .sep-old').forEach((x) => x.remove()); toast('Historique radio supprimé.', 'ok'); } }, '🗑 Supprimer l\'historique radio') : null));
}
startArchive();

// =====================================================================
// Fin d'affaire : évaluation
// =====================================================================
async function onClosed(call) {
  const res = evaluate(call);
  res.mode = call.mode; res.maxSimultaneous = G.maxSim || 1;
  res.gain = earn(res.transferred || res.reduced ? Math.min(res.note, 10) : res.note); // l'affaire rapporte de l'argent au centre (un appel transféré rapporte peu : c'est un autre centre qui le traite)
  res.callBilan = call.bilan?.text || ''; res.bilanSentTo = call.bilan?.sentTo || []; // (« bilan » = compte rendu des équipes, ne pas écraser)
  evaluations[call.id] = res;
  // Affaire clôturée : la fiche se vide (on passe à l'appel suivant s'il y en a un, sinon fiche vierge).
  // Elle reste consultable dans l'historique et dans l'évaluation.
  if (G.activeId === call.id) {
    const next = G.calls.find((c) => !c.closedAt && ['active', 'hold', 'ringing'].includes(c.status));
    select(next ? next.id : null);
  }
  res.xp = Math.round(res.xp * R.xpMult()); // roue : double XP / garde de folie
  const news = await P.recordMission({ ...res, errors: res.errors });
  res.news = news;
  res.extra = R.afterMission(res); // carnet, médailles, série, colis du chef
  for (const x of res.extra) notify({ kind: 'ok', text: x });
  notify({ kind: 'ok', text: `Affaire ${call.num} clôturée : ${res.note}/20` });
  renderHistory(); renderCalls();
  evalQueue.push({ call, res });
  if ($('#modal').classList.contains('hidden')) showNextEval();
}
function showNextEval() { const x = evalQueue.shift(); if (x) showEval(x.call, x.res); }

const noteCls = (n) => (n >= 14 ? 'g' : n >= 10 ? 'm' : 'b');
function showEval(call, r) {
  const card = el('div', {},
    el('button', { class: 'btn ghost close', onclick: () => { hideModal(); showNextEval(); } }, '✕'),
    el('div', { class: 'eval-head' },
      el('div', { class: `big-note note ${noteCls(r.note)}` }, `${r.note}`),
      el('div', {}, el('h2', {}, `${r.titre}`), el('div', { class: 'muted' }, `Affaire ${call.num} · ${r.adresse} · appelant : ${r.profil}`),
        el('div', { class: 'muted' }, `Temps de traitement : ${fmtDuration(r.total)} · communication ${fmtDuration(r.duration)} · moyens : ${r.engaged.join(', ') || 'aucun'}`),
        el('div', { style: 'margin-top:4px;color:var(--cyan)' }, `+${r.news?.xp ?? r.xp} XP`))),
    el('h3', {}, 'Détail de la note'),
    ...r.crit.map((c) => el('div', { class: 'crit' }, el('span', {}, c.label), el('div', { class: 'bar' }, el('i', { style: `width:${(c.score / c.max) * 100}%;background:${c.score >= 1.5 ? 'var(--green)' : c.score >= 1 ? 'var(--yellow)' : 'var(--red)'}` })), el('b', {}, `${c.score}/${c.max}`), el('small', {}, c.detail))),
    el('div', { class: 'cols3' },
      el('div', {}, el('h3', {}, '✔ Décisions pertinentes'), el('ul', { class: 'lst-good' }, ...(r.good.length ? r.good : ['—']).map((x) => el('li', {}, x)))),
      el('div', {}, el('h3', {}, '✖ Erreurs'), el('ul', { class: 'lst-err' }, ...(r.errors.length ? r.errors : ['Aucune erreur relevée.']).map((x) => el('li', {}, x)))),
      el('div', {}, el('h3', {}, '⚠ Informations oubliées'), el('ul', { class: 'lst-forg' }, ...(r.forgotten.length ? r.forgotten : ['Rien d\'oublié.']).map((x) => el('li', {}, x))))),
    r.bilan ? el('div', {}, el('h3', {}, '📻 Bilan des équipes'), el('p', {}, r.bilan)) : null,
    r.callBilan ? el('details', {}, el('summary', {}, `📋 Bilan de l'appel${r.bilanSentTo?.length ? ' (transmis)' : ' (non transmis)'}`), el('pre', { class: 'bilan' }, r.callBilan)) : null,
    el('div', { class: 'muted small' }, `Lieu réel : ${call.loc.label} (${call.locMode === 'road' ? 'appelant sur une route' : call.locMode === 'wrongcommune' ? 'appelant trompé de commune' : call.locMode === 'unknown' ? 'appelant ne connaissant pas l\'adresse' : call.locMode === 'isolated' ? 'zone isolée' : call.locMode === 'partial' ? 'adresse incomplète' : 'adresse complète'}).`),
    r.extra?.length ? el('div', { class: 'brief', style: 'margin-top:10px' }, ...r.extra.map((x) => el('div', {}, x))) : null,
    r.news?.gradeUp ? el('div', { class: 'brief', style: 'margin-top:10px' }, `🎖 Promotion : vous êtes désormais ${r.news.gradeUp.nom} ! De nouveaux scénarios sont débloqués.`) : null,
    ...(r.news?.achievements || []).map((a) => el('div', { class: 'brief', style: 'margin-top:6px' }, `🏆 Succès débloqué : ${a.nom} — ${a.desc}`)),
    ...(r.news?.challenges || []).map((c) => el('div', { class: 'brief', style: 'margin-top:6px' }, `🎯 Défi du jour réussi : ${c.nom} (+100 XP)`)),
    el('div', { style: 'margin-top:14px;display:flex;gap:8px;justify-content:flex-end' },
      G.mode === 'scenario' ? el('button', { class: 'btn', onclick: () => { hideModal(); showScenarios(); } }, '🎬 Autre scénario') : null,
      el('button', { class: 'btn primary', onclick: () => { hideModal(); showNextEval(); } }, 'Continuer')));
  showModal(card);
}

function renderHistory() {
  const box = $('#history');
  box.innerHTML = '';
  const closed = G.calls.filter((c) => c.closedAt).reverse();
  if (!closed.length) { box.append(el('div', { class: 'empty' }, 'Les affaires clôturées de la session apparaîtront ici. L\'historique complet est dans le tableau de bord.')); return; }
  for (const c of closed) {
    const r = evaluations[c.id];
    box.append(el('div', { class: 'hrow', onclick: () => r && showEval(c, r) },
      el('span', { class: 'dim' }, fmtTime(c.closedAt)), el('span', {}, el('b', {}, c.tpl.titre), el('br'), el('small', { class: 'muted' }, `${c.num} · ${c.loc.label}`)),
      r ? el('span', { class: `note ${noteCls(r.note)}` }, `${r.note}`) : el('span')));
  }
}

// =====================================================================
// Informations
// =====================================================================
function renderInfo() {
  const c = activeCall();
  const box = $('#infoPane');
  box.innerHTML = '';
  if (c && G.mode === 'scenario') box.append(el('h3', {}, '🎬 Briefing du scénario'), el('div', { class: 'brief' }, el('b', {}, c.tpl.titre), el('br'), c.tpl.brief || ''));
  if (c) {
    const rev = [...c.revealed].map((k) => FACT_LABELS[k] || k);
    box.append(el('h3', {}, '🧠 Informations obtenues sur cet appel'), el('div', { class: 'muted' }, rev.length ? rev.join(' · ') : 'Aucune pour l\'instant.'));
    const adv = [...c.advice].map((a) => ADVICE_LABELS[a] || a);
    box.append(el('h3', {}, '🗣 Conseils donnés'), el('div', { class: 'muted' }, adv.length ? adv.join(' · ') : 'Aucun pour l\'instant.'));
  }
  box.append(el('h3', {}, '📋 Méthode de traitement d\'un appel'), el('ul', {},
    ...['Décrocher vite, se présenter.', 'Faire décrire l\'événement : « Que se passe-t-il ? »', 'Localiser : adresse, commune, code postal, étage, digicode, repères. Relire l\'adresse à l\'appelant.',
      'Valider l\'adresse sur la carte (onglet Localisation).', 'Évaluer : nombre de victimes, conscience, respiration, risques.', 'Qualifier la fiche (3 niveaux) et la gravité, utiliser les raccourcis.',
      'Engager les moyens adaptés les plus proches (bouton ⚡ Proposition).', 'Conseiller l\'appelant (sécurité, gestes simples), annoncer l\'arrivée des secours.', 'Suivre l\'intervention : acquitter les messages radio, répondre aux demandes de renfort.'].map((x) => el('li', {}, x))));
  box.append(el('h3', {}, '⌨ Raccourcis clavier'), el('ul', {}, el('li', {}, 'F2 : activer / couper le micro'), el('li', {}, 'F4 : décrocher l\'appel qui sonne'), el('li', {}, 'Échap : fermer une fenêtre'), el('li', {}, 'Entrée : envoyer votre phrase')));
}
bus.on('call:fact', ({ call }) => { if (call.id === G.activeId && $('[data-pane="info"]').classList.contains('active')) renderInfo(); });

// Bandeau « Infos recueillies » sous la conversation : tout ce que l'appelant a répondu, en un coup d'œil
function renderInfoStrip() {
  const c = activeCall();
  const box = $('#infoStrip');
  if (!box) return;
  if (!c) { box.classList.add('hidden'); return; }
  const items = infoItems(c);
  box.classList.toggle('hidden', !items.length);
  $('#infoCount').textContent = items.length ? `(${items.length})` : '';
  $('#infoList').replaceChildren(...items.flatMap(([k, v]) => [el('b', {}, k), el('span', {}, v)]));
}
bus.on('call:fact', ({ call }) => { if (call.id === G.activeId) setTimeout(renderInfoStrip, 1000); });
bus.on('ticket:change', (c) => { if (c.id === G.activeId) renderInfoStrip(); });
bus.on('call:location', renderInfoStrip);
bus.on('call:geoloc', renderInfoStrip);
bus.on('call:select', renderInfoStrip);

// =====================================================================
// Fenêtres : accueil, missions, tableau de bord, paramètres, aide
// =====================================================================
function showModal(content) { const card = $('#modalCard'); card.innerHTML = ''; card.append(content); $('#modal').classList.remove('hidden', 'start'); }
// Avant le début de la partie, l'écran du début laisse la barre du haut visible et utilisable (réglages, aide, suivi…) ;
// quand on ferme un de ces menus, on revient à l'écran du début.
let startShown = false;
const startOpen = () => $('#modal').classList.contains('start') && !$('#modal').classList.contains('hidden');
function hideModal() {
  $('#modal').classList.add('hidden'); $('#modal').classList.remove('start');
  if (startShown && !G.mode) setTimeout(() => { if (!G.mode && $('#modal').classList.contains('hidden') && !document.querySelector('.v3d')) showStart(); }, 60);
}

// Encadré « Voix ultra-réalistes » : téléchargement unique, test, réglage
const SAMPLES = [
  '[inspire] Allô ? Allô, les pompiers ? Il faut venir vite, mon mari ne répond plus !',
  'Oui, attendez, je regarde. C\'est au 12 rue de la République, au deuxième étage.',
  '[soupir] Mais je vous l\'ai déjà dit ! C\'est bien dans cette ville, pas à côté.',
  'Ah… merci. Merci beaucoup, j\'entends les sirènes.',
];
function voicesBox() {
  const box = el('div', { class: 'voices-box' });
  let lastPct = -1;
  const go = async (id) => {
    const p = download(id);
    draw();
    try { await p; toast('Voix installées ! Les prochains appelants parleront avec ces voix.', 'ok', 7000); warmUp(); }
    catch (e) { toast(`Téléchargement interrompu (${e.message}). Réessayez, de préférence en Wi-Fi.`, 'err', 9000); }
    renderIndicators(); draw();
  };
  const test = () => {
    unlockAudio();
    const g = Math.random() < 0.5 ? 'f' : 'm';
    const who = { gender: g, profile: g === 'f' ? 'femme' : 'homme', rate: 1 };
    testVoice(who, SAMPLES[Math.floor(Math.random() * SAMPLES.length)]).catch((e) => toast(`Erreur : ${e.message}`, 'err'));
    toast(`${who.neuralName || 'Voix neuronale'} (${g === 'f' ? 'femme' : 'homme'})`, 'ok');
  };
  function draw() {
    box.innerHTML = '';
    if (!neural.supported) { box.append(el('div', { class: 'muted small' }, 'Voix ultra-réalistes non disponibles sur ce navigateur (voix de l\'appareil utilisées).')); return; }
    if (neural.downloading) {
      const pct = neural.downloading.pct;
      box.append(el('div', {}, `⏬ Téléchargement des voix… ${pct} %`), el('div', { class: 'dl-bar' }, el('i', { style: `width:${pct}%` })),
        el('div', { class: 'muted small' }, 'Vous pouvez jouer pendant ce temps : les voix seront utilisées dès la fin du téléchargement.'));
      return;
    }
    const inst = Object.keys(neural.installed).filter((k) => neural.installed[k]);
    // liste des packs encore à télécharger, avec la taille qui reste vraiment à télécharger
    const packList = (primary) => el('div', { class: 'pack-list' }, ...Object.entries(PACKS)
      .filter(([, p]) => !p.models.every((m) => neural.installed[m]))
      .map(([id, p]) => {
        const missing = p.models.filter((m) => !neural.installed[m]);
        const left = missing.reduce((s, m) => s + MODELS[m].mb, 0) + (neural.engine ? 0 : 29);
        const added = missing.reduce((s, m) => s + (m === 'upmc' ? 2 : 1), 0); // upmc = 2 voix (homme + femme)
        return el('div', { class: 'pack-row' },
          el('div', {}, el('b', {}, `${p.label} — ${added < p.voices ? `+${added} voix` : `${p.voices} voix`}`), el('div', { class: 'muted small' }, p.desc)),
          el('button', { class: `btn sm ${id === primary ? 'primary' : ''}`, onclick: () => go(id) }, `Télécharger (${left} Mo)`));
      }));
    if (neural.engine && inst.length) {
      const cb = el('input', { type: 'checkbox', checked: neural.enabled || null });
      cb.addEventListener('change', () => { neural.enabled = cb.checked; P.profile.settings.neural = cb.checked; P.saveProfile(); renderIndicators(); });
      const n = installedVoices(), max = PACKS.tout.voices;
      box.append(el('div', {}, el('b', {}, `Voix ultra-réalistes installées : ${n} voix sur ${max}`)),
        el('div', { class: 'vb-row' }, el('label', { class: 'chk' }, cb, ' Utiliser ces voix'),
          el('button', { class: 'btn sm', onclick: test }, '▶ Écouter un exemple'),
          el('button', { class: 'btn ghost sm', onclick: async () => { if (confirm('Supprimer les voix téléchargées de cet appareil ? (vous pourrez les retélécharger)')) { await removeVoices(); renderIndicators(); draw(); } } }, 'Supprimer')));
      if (n < max) box.append(el('div', { class: 'muted small', style: 'margin-top:6px' }, 'Ajouter des voix :'), packList('tout'));
      if (neural.failed) box.append(el('div', { class: 'small', style: 'color:var(--orange)' }, '⚠ Le moteur de voix a rencontré un problème sur cet appareil : voix de l\'appareil utilisées en secours.'));
      return;
    }
    box.append(el('div', {}, el('b', {}, 'Voix ultra-réalistes (recommandé)')),
      el('div', { class: 'muted small' }, 'De vraies voix humaines, différentes à chaque appel, avec le son du téléphone, des émotions (panique, agacement, soulagement), une voix qui tremble et de vrais chuchotements. Gratuites, téléchargées une seule fois, elles marchent ensuite sans Internet. Wi-Fi conseillé.'),
      packList('essentiel'));
  }
  const off = bus.on('neural:progress', (d) => { if (!box.isConnected) { off(); return; } if (!d || d.pct !== lastPct) { lastPct = d?.pct; draw(); } });
  draw();
  return box;
}

function showStart() {
  const nameInput = el('input', { type: 'text', value: P.profile.name || 'Opérateur', maxlength: 30 });
  const status = el('ul', { class: 'small' },
    el('li', {}, `Intelligence artificielle : ${aiState.ollama ? `Ollama local actif (${aiState.models.join(', ')})` : 'moteur de dialogue intégré (installez Ollama pour des conversations encore plus libres)'}`),
    el('li', {}, `Reconnaissance vocale : ${voiceState.sttSupported ? 'disponible (bouton 🎙 ou F2)' : 'indisponible dans ce navigateur → clavier'}`),
    el('li', {}, `Synthèse vocale : ${aiState.piper ? 'Piper (local)' : `voix Windows (${voiceState.voices.length} voix françaises détectées)`}`),
    el('li', {}, `Internet : ${aiState.online ? 'disponible (API Adresse, fonds de carte, itinéraires)' : 'absent → mode hors ligne'}`),
    el('li', {}, `Adresses hors ligne : ${aiState.gazetteer || 0}`));
  let poste = P.profile.settings.poste || '112';
  const posteGrid = el('div', { class: 'poste-grid' });
  const drawPostes = () => {
    posteGrid.innerHTML = '';
    for (const id of ['112', '18', '17', '15']) {
      const p = POSTES[id];
      posteGrid.append(el('button', { type: 'button', class: `poste-card ${poste === id ? 'on' : ''}`, onclick: () => { poste = id; drawPostes(); } },
        el('b', {}, `${{ 112: '🆘', 18: '🚒', 17: '🚓', 15: '🚑' }[id]} ${p.label}`), el('small', {}, p.desc)));
    }
  };
  drawPostes();
  const start = (mode) => {
    unlockAudio();
    P.profile.name = nameInput.value.trim() || 'Opérateur';
    P.profile.settings.poste = poste; setPoste(poste);
    P.saveProfile(); renderProfile();
    hideModal();
    if (mode === 'libre') { startMode('libre'); $('#modeBadge').textContent = 'MODE LIBRE'; toast('Mode libre : les appels vont arriver. Restez vigilant !', 'ok'); }
    else showScenarios();
  };
  showModal(el('div', {},
    el('h2', {}, '🚨 URGENCE 18 V3 — Simulateur de régulation des secours'),
    el('p', {}, `📍 Secteur de ${getRegion().city.nom} : ${getRegion().counts.fire} casernes, ${getRegion().counts.police} commissariats et brigades, ${getRegion().counts.hosp} hôpitaux, hélicoptère et adresses réelles. `, el('button', { class: 'btn sm', onclick: () => { hideModal(); showCityPicker({ change: true }); } }, 'Changer de ville')),
    el('p', { class: 'muted' }, 'Simulation pédagogique et fictive d\'un centre de traitement de l\'alerte des sapeurs-pompiers. Ne jamais utiliser pour de vraies urgences : en cas d\'urgence réelle, composez le 18 ou le 112.'),
    el('div', { class: 'form-row' }, el('label', {}, 'Nom de l\'opérateur'), nameInput),
    (neural.supported && !(neural.engine && Object.values(neural.installed).some(Boolean))) || neural.downloading ? voicesBox() : null,
    el('h3', {}, '1. Votre poste'), posteGrid,
    el('h3', {}, '2. Mode de jeu'),
    el('div', { class: 'mode-grid' },
      el('div', { class: 'mode-card', onclick: () => start('scenario') }, el('h4', {}, '🎬 Mode scénarisé'), el('p', {}, 'Choisissez une intervention préparée, avec un briefing et des objectifs. Idéal pour apprendre.')),
      el('div', { class: 'mode-card', onclick: () => start('libre') }, el('h4', {}, '🌐 Mode libre'), el('p', {}, 'Une garde complète : les appels arrivent en continu, parfois en même temps. Lieux, appelants et événements changent à chaque partie.'))),
    el('div', { class: 'pwa-install install-hint' + (pwa.installed ? ' hidden' : '') },
      el('span', {}, '📲 Envie de l\'avoir comme une appli (plein écran, icône sur l\'écran d\'accueil, jouable hors ligne) ? C\'est facultatif.'),
      el('button', { class: 'btn sm primary' }, 'Installer')),
    el('h3', {}, 'État des composants'), status));
  $('#modal').classList.add('start'); startShown = true;
}

function showScenarios() {
  const g = P.grade();
  const groups = {};
  const all = SCENARIOS.filter((s) => !s.hidden && scenarioPostes(s).includes(G.poste));
  const mine = all.filter((s) => !s.rare && !s.special);
  for (const s of mine) (groups[s.domaine] ||= []).push(s);
  const sea = SEASONS[currentSeason()];
  const card = (s, extra = '') => el('div', { class: `scen ${extra}`, onclick: () => launchScenario(s.id) },
    el('h5', {}, s.titre), el('span', { class: `dom ${s.domaine.split(' ')[0]}` }, s.categorie), ' ', el('span', { class: 'diff' }, '★'.repeat(s.difficulte) + '☆'.repeat(3 - s.difficulte)), el('p', {}, s.brief));
  const specials = SCENARIOS.filter((s) => s.special && !s.hidden);
  const rares = SCENARIOS.filter((s) => s.rare);
  const content = el('div', {},
    el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'),
    el('h2', {}, '🎬 Missions'),
    el('p', { class: 'muted' }, `Poste : ${POSTES[G.poste].label}. Grade actuel : ${g.nom}. ${isAdmin() ? '🔑 Mode administrateur : toutes les missions sont débloquées.' : 'Les scénarios de difficulté supérieure se débloquent en progressant.'}`),
    el('div', { class: 'form-row' }, el('label', {}, 'Changer de poste'), (() => {
      const sel = el('select', {}, ...Object.entries(POSTES).map(([id, p]) => el('option', { value: id, selected: id === G.poste || null }, p.label)));
      sel.addEventListener('change', () => { P.profile.settings.poste = sel.value; P.saveProfile(); setPoste(sel.value); showScenarios(); });
      return sel;
    })()),
    el('div', { style: 'display:flex;gap:8px;margin-bottom:6px' },
      el('button', { class: 'btn primary', onclick: () => { hideModal(); startMode('libre'); $('#modeBadge').textContent = 'MODE LIBRE'; } }, '🌐 Passer en mode libre'),
      el('button', { class: 'btn', onclick: () => { let pool = mine.filter((s) => s.difficulte <= G.unlockedDifficulty); if (!pool.length) pool = mine; launchScenario(pickFresh(pool).id); } }, '🎲 Scénario aléatoire'),
      el('button', { class: 'btn', title: 'Garde de nuit : carte de nuit, plus de feux, rixes, cambriolages et malaises nocturnes', onclick: () => { hideModal(); startMode('libre', { night: true }); $('#modeBadge').textContent = 'GARDE DE NUIT'; toast('🌙 Garde de nuit : les appels arrivent…', 'ok'); } }, '🌙 Garde de nuit')),
    el('p', { class: 'muted small' }, `${sea.icon} Saison : ${sea.label}. Les appels de saison arrivent plus souvent en mode libre.`),
    el('div', {}, el('h3', {}, '⭐ Missions spéciales (grands événements, toujours disponibles)'),
      el('div', { class: 'scen-grid' }, ...specials.map((s) => card(s, 'special')))),
    el('div', {}, el('h3', {}, `✨ Appels insolites (${rares.filter((s) => P.profile.rare?.[s.id]).length}/${rares.length} dans le carnet)`),
      el('div', { class: 'scen-grid' }, ...rares.map((s) => card({ ...s, titre: `${s.emoji} ${s.titre}${P.profile.rare?.[s.id] ? ' ✔' : ''}` }, 'rare')))),
    ...Object.entries(groups).map(([dom, list]) => el('div', {}, el('h3', {}, dom),
      el('div', { class: 'scen-grid' }, ...list.map((s) => {
        const lock = s.difficulte > G.unlockedDifficulty;
        return el('div', { class: `scen ${lock ? 'lock' : ''}`, onclick: () => { if (!lock || confirm('Ce scénario est prévu pour un grade plus élevé (plus difficile). Le lancer quand même ?')) launchScenario(s.id); }, title: lock ? 'Prévu pour un grade plus élevé : jouable quand même' : '' },
          el('h5', {}, `${lock ? '🔒 ' : ''}${s.titre}`),
          el('span', { class: `dom ${s.domaine.split(' ')[0]}` }, s.categorie), ' ', el('span', { class: 'diff' }, '★'.repeat(s.difficulte) + '☆'.repeat(3 - s.difficulte)),
          el('p', {}, s.brief));
      })))));
  showModal(content);
}

function launchScenario(id) {
  hideModal();
  startMode('scenario', { tplId: id });
  $('#modeBadge').textContent = 'MODE SCÉNARISÉ';
  toast('Un appel va arriver… soyez prêt à décrocher !', 'ok');
}

async function showDashboard() {
  const p = P.profile, s = p.stats, g = P.grade(), n = P.nextGrade();
  const missions = await P.listMissions();
  const avg = s.missions ? (s.sumNote / s.missions).toFixed(1) : '—';
  const today = new Date().toISOString().slice(0, 10);
  showModal(el('div', {},
    el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'),
    el('h2', {}, `📊 Tableau de bord — ${p.name}`),
    el('p', { class: 'muted' }, `${g.nom} · niveau ${P.level()} · ${p.xp} XP${n ? ` · prochain grade : ${n.nom} à ${n.xp} XP` : ' · grade maximal atteint'}`),
    el('div', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('small', {}, 'Interventions'), el('b', {}, s.missions)),
      el('div', { class: 'kpi' }, el('small', {}, 'Note moyenne'), el('b', {}, avg)),
      el('div', { class: 'kpi' }, el('small', {}, 'Meilleure note'), el('b', {}, s.best || '—')),
      el('div', { class: 'kpi' }, el('small', {}, 'Localisations précises'), el('b', {}, s.perfectLoc))),
    el('h3', {}, 'Par domaine'),
    el('div', { class: 'kpis' }, ...['Secours à personne', 'Incendie', 'Opérations diverses'].map((d) => { const x = s.byDomain[d]; return el('div', { class: 'kpi' }, el('small', {}, d), el('b', {}, x ? (x.sum / x.n).toFixed(1) : '—'), el('small', {}, x ? `${x.n} intervention(s)` : '')); })),
    el('h3', {}, '🎯 Défis du jour'),
    el('div', { class: 'ach' }, ...P.todaysChallenges().map((c) => el('div', { class: p.challengesDone[`${today}:${c.id}`] ? 'got' : '' }, el('b', {}, c.nom), el('br'), c.desc))),
    el('h3', {}, '🏆 Succès'),
    el('div', { class: 'ach' }, ...P.ACHIEVEMENTS.map((a) => el('div', { class: p.achievements[a.id] ? 'got' : '' }, el('b', {}, a.nom), el('br'), a.desc))),
    el('h3', {}, '🗂 Historique des missions'),
    missions.length ? el('table', { class: 'tbl' }, el('tr', {}, ...['Date', 'Mission', 'Mode', 'Lieu', 'Note', 'XP'].map((h) => el('th', {}, h))),
      ...missions.slice(0, 60).map((m) => el('tr', {}, el('td', {}, fmtDate(m.date)), el('td', {}, m.titre), el('td', {}, m.mode === 'libre' ? 'Libre' : 'Scénarisé'), el('td', {}, m.adresse || ''), el('td', {}, el('span', { class: `note ${noteCls(m.note)}` }, m.note)), el('td', {}, m.xp))))
      : el('div', { class: 'muted' }, 'Aucune mission enregistrée.')));
}

function showSettings() {
  const s = P.profile.settings;
  const speed = el('select', {}, ...[[1, 'Temps réel (×1)'], [3, 'Rapide (×3)'], [6, 'Normal jeu (×6)'], [12, 'Très rapide (×12)'], [30, 'Test (×30)']].map(([v, l]) => el('option', { value: v, selected: s.speed == v || null }, l)));
  const tts = el('input', { type: 'checkbox', checked: s.tts !== false || null });
  const ai = el('input', { type: 'checkbox', checked: s.ai !== false || null });
  const hands = el('input', { type: 'checkbox', checked: s.micAuto !== false || null });
  const chips = el('input', { type: 'checkbox', checked: s.chips !== false || null });
  const autoFill = el('select', {}, ...Object.entries(FILL_MODES).map(([k, l]) => el('option', { value: k, selected: autoFillState.mode === k || null }, l)));
  const radioV = el('input', { type: 'checkbox', checked: s.radioVoice === true || null });
  const casV = el('input', { type: 'checkbox', checked: s.caserneVoice !== false || null });
  const chatV = el('input', { type: 'checkbox', checked: s.radioChat !== false || null });
  const pace = el('select', {}, ...Object.entries(CALL_PACE).map(([k, v]) => el('option', { value: k, selected: (s.pace || 'normal') === k || null }, v.label)));
  const mix = el('input', { type: 'checkbox', checked: s.mixCalls !== false || null });
  const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume ?? 0.5 });
  const ringSel = el('select', {}, ...Object.entries(RING_SOUNDS).map(([k, v]) => el('option', { value: k, selected: audioState.ringSound === k || null }, v.label)));
  const casSel = el('select', {}, ...Object.entries(CASERNE_SOUNDS).map(([k, v]) => el('option', { value: k, selected: audioState.caserneSound === k || null }, v.label)));
  const save = () => {
    Object.assign(s, { speed: +speed.value, tts: tts.checked, ai: ai.checked, volume: +vol.value, chips: chips.checked, micAuto: hands.checked, fillMode: autoFill.value, ringSound: ringSel.value, caserneSound: casSel.value, autoFill: autoFill.value !== 'rien', radioVoice: radioV.checked, caserneVoice: casV.checked, radioChat: chatV.checked, pace: pace.value, mixCalls: mix.checked });
    applySettings(); P.saveProfile(); renderChips(); renderIndicators();
    if (!hands.checked && voiceState.wanted) stopListening();
    updateMicUI();
    hideModal(); toast('Paramètres enregistrés.', 'ok');
  };
  showModal(el('div', {},
    el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'),
    el('h2', {}, '⚙ Paramètres'),
    el('div', { class: 'help-tour' }, el('button', { class: 'btn sm', onclick: () => { hideModal(); setTimeout(showHelp, 80); } }, '❓ Aide'), ' ', el('button', { class: 'btn sm primary', onclick: () => { hideModal(); setTimeout(() => replayFull(), 80); } }, '🎓 Didacticiel'), ' ', el('button', { class: 'btn sm', onclick: () => { hideModal(); setTimeout(() => replayNews(pwa.version || '9.9.9'), 80); } }, '✨ Nouveautés')),
    el('h3', {}, '👤 Compte'),
    el('div', { class: 'form-row' }, el('label', {}, account ? `Connecté : ${account.name}${account.email ? ` (${account.email})` : ''} · matricule ${account.matricule}` : 'Non connecté'),
      el('button', { class: 'btn danger sm', onclick: () => { if (confirm('Se déconnecter ? Au prochain lancement, il faudra entrer votre nom et votre mot de passe.')) logout(); } }, 'Se déconnecter')),
    cloudRow(),
    el('div', { class: 'form-row' }, el('label', {}, 'Vitesse de la simulation (trajets, interventions)'), speed),
    el('div', { class: 'form-row' }, el('label', {}, 'Rythme des appels (mode libre)'), pace),
    el('div', { class: 'form-row' }, el('label', {}, 'Recevoir des appels de tous les services'), mix, el('span', { class: 'muted small' }, 'Au 17, vous recevrez aussi des feux, des malaises… à transmettre au bon service, comme en vrai.')),
    el('div', { class: 'form-row' }, el('label', {}, 'Voix des appelants'), tts, el('button', { class: 'btn sm', onclick: () => { unlockAudio(); voiceState.ttsEnabled = true; const g = Math.random() < 0.5 ? 'f' : 'm'; const t = { gender: g, prenom: 'Test', nom: 'Voix', rate: 1 + (Math.random() - 0.5) * 0.12, pitch: (g === 'f' ? 1.1 : 0.9) + (Math.random() - 0.5) * 0.2 }; speak('[inspire] Allô, les pompiers ? Euh… oui, je vous entends. [soupir] Mais je vous l\'ai déjà dit, c\'est au douze !', t, 60, { annoyed: true }); toast(`Voix : ${t.neuralName || t.voiceName || 'par défaut'}`, 'ok'); } }, '▶ Tester (voix au hasard)')),
    el('h3', {}, '🗣 Voix des appelants'), voicesBox(),
    el('div', { class: 'form-row' }, el('label', {}, 'Utiliser l\'IA locale Ollama si présente'), ai, el('span', { class: 'muted small' }, aiState.ollama ? `détectée : ${aiState.models.join(', ')}` : 'non détectée')),
    el('div', { class: 'form-row' }, el('label', {}, 'Micro toujours ouvert (se rallume à chaque appel décroché)'), hands),
    el('div', { class: 'form-row' }, el('label', {}, 'Afficher les questions rapides'), chips),
    el('div', { class: 'form-row' }, el('label', {}, 'Entendre la radio (voix des engins avec le son du talkie-walkie)'), radioV, el('button', { class: 'btn sm', onclick: () => { unlockAudio(); radioVoice.enabled = true; testRadioVoice(); } }, '▶ Écouter')),
    el('div', { class: 'form-row' }, el('label', {}, 'Les équipes discutent entre elles sur le canal commun'), chatV),
    el('div', { class: 'form-row' }, el('label', {}, 'Annonce en caserne (gong puis « Départ FPT 1, départ VSAV 1 » quand les engins partent)'), casV, el('button', { class: 'btn sm', onclick: () => { unlockAudio(); caserne.enabled = true; testCaserne(); } }, '▶ Écouter')),
    el('div', { class: 'form-row' }, el('label', {}, 'Remplissage de la fiche'), autoFill, el('span', { class: 'muted small' }, 'Par défaut : sur ordinateur, seule l\'adresse est notée automatiquement (vous tapez le reste, et l\'appelant vous laisse presque deux fois plus de temps avant de s\'impatienter) ; sur téléphone, tout est noté.')),
    el('div', { class: 'form-row' }, el('label', {}, 'Sonnerie du téléphone (appel entrant)'), ringSel, el('button', { class: 'btn sm', onclick: () => previewRing(ringSel.value) }, '▶ Écouter')),
    el('div', { class: 'form-row' }, el('label', {}, 'Sonnerie d\'alerte de la caserne (avant « Départ… »)'), casSel, el('button', { class: 'btn sm', onclick: () => previewCaserne(casSel.value) }, '▶ Écouter')),
    el('div', { class: 'form-row' }, el('label', {}, 'Volume des sons'), vol, el('button', { class: 'btn sm', onclick: () => { audioState.volume = +vol.value; beep.radio(); } }, '▶')),
    el('div', { class: 'form-row' }, el('label', {}, 'Détection des composants'), el('button', { class: 'btn sm', onclick: async () => { await refreshStatus(true); renderIndicators(); toast(`IA : ${aiState.ollama ? 'Ollama OK' : 'moteur intégré'} · Internet : ${aiState.online ? 'OK' : 'absent'}`, 'ok'); } }, '🔄 Relancer la détection')),
    el('div', { class: 'form-row' }, el('label', {}, `Version : ${versionLabel()}`),
      el('button', { class: 'btn sm', onclick: checkForUpdate }, '🔄 Rechercher une mise à jour'),
      pwa.installed ? el('span', { class: 'muted small' }, 'application installée') : el('button', { class: 'btn sm', onclick: installApp }, '📲 Installer l\'application')),
    el('div', { class: 'form-row' }, el('label', {}, `📍 Ma ville : ${getRegion()?.city.nom || '—'} (${getRegion()?.counts?.fire ?? 0} casernes, ${getRegion()?.counts?.police ?? 0} police / gendarmerie, ${getRegion()?.counts?.hosp ?? 0} hôpitaux)`),
      el('button', { class: 'btn sm', onclick: () => { if (G.calls.some((c) => !c.closedAt) && !confirm('Des appels sont en cours : ils seront perdus. Changer de ville quand même ?')) return; hideModal(); showCityPicker({ change: true }); } }, 'Changer de ville')),
    el('div', { class: 'form-row' }, el('label', {}, 'Version précédente du jeu (Arles)'), el('a', { class: 'btn sm', href: '../v2/', target: '_blank', rel: 'noopener' }, 'Ouvrir la version 2')),
    adminRow(),
    el('div', { class: 'form-row' }, el('label', {}, 'Progression'), el('button', { class: 'btn danger sm', onclick: async () => { if (confirm('Effacer toute la progression (XP, succès, historique) ?')) { await P.resetProgress(); toast('Progression réinitialisée.', 'ok'); } } }, 'Réinitialiser')),
    el('div', { style: 'text-align:right;margin-top:12px' }, el('button', { class: 'btn primary', onclick: save }, 'Enregistrer'))));
}

// ⚙ Paramètres → Code administrateur : toutes les missions + examens de grade à la suite
function adminRow() {
  const row = el('div', { class: 'form-row admin-row' });
  const draw = (msg = '') => {
    if (isAdmin()) {
      row.replaceChildren(el('label', {}, '🔑 Mode administrateur activé'),
        el('span', { class: 'muted small' }, 'Toutes les missions sont débloquées ; les examens de grade se passent à la suite (dans 🎁 Récompenses), il faut toujours les réussir.'),
        el('button', { class: 'btn sm', onclick: () => { disableAdmin(); toast('Mode administrateur désactivé.', 'ok'); draw(); } }, 'Désactiver'));
      return;
    }
    const input = el('input', { type: 'password', placeholder: 'Code administrateur', autocomplete: 'off', maxlength: 40 });
    const go = async () => {
      if (!input.value.trim()) return;
      if (await enableAdmin(input.value)) { toast('🔑 Mode administrateur activé : toutes les missions sont débloquées.', 'ok', 6000); draw(); }
      else draw('Code incorrect.');
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    row.replaceChildren(el('label', {}, '🔑 Code administrateur'), input, el('button', { class: 'btn sm', onclick: go }, 'Valider'), msg ? el('span', { class: 'warn-txt small' }, msg) : null);
  };
  draw();
  return row;
}

function showHelp() {
  showModal(el('div', {},
    el('button', { class: 'btn ghost close', onclick: hideModal }, '✕'),
    el('h2', {}, '❓ Aide'),
    el('div', { class: 'help-tour' }, el('button', { class: 'btn primary', onclick: () => { hideModal(); setTimeout(() => replayFull(), 80); } }, '🎓 Lancer le didacticiel'), ' ', el('button', { class: 'btn', onclick: () => { hideModal(); setTimeout(() => replayNews(pwa.version || '9.9.9'), 80); } }, '✨ Voir les nouveautés')),
    el('h3', {}, 'Déroulement'), el('ol', {},
      ...['Un appel sonne (colonne de gauche, clignote en rouge) : cliquez sur « Décrocher » (ou F4).',
        'Discutez librement avec l\'appelant : micro (🎙 / F2) ou clavier. Il comprend les questions reformulées et révèle les informations progressivement.',
        'Onglet 📍 Localisation : les éléments d\'adresse dits par l\'appelant sont détectés automatiquement. Lancez la recherche, vérifiez, puis « Valider ». Le marqueur apparaît sur la carte et la fiche est remplie.',
        'Remplissez la fiche : qualification 3 niveaux, victimes, gravité, compléments (étage, digicode…), raccourcis (VL, PL, Inconscience…).',
        'Sélectionnez les véhicules (ou ⚡ Proposition) puis « Engager ». Suivez-les sur la carte et dans la console radio. Acquittez les messages (« Reçu ») et répondez aux demandes de renfort.',
        'Quand l\'intervention est terminée et la communication raccrochée, l\'affaire est clôturée et notée sur 20.'].map((x) => el('li', {}, x))),
    el('h3', {}, 'Bon à savoir'), el('ul', {},
      el('li', {}, 'Si vous ne relisez pas l\'adresse, l\'appelant peut s\'être trompé de commune…'),
      el('li', {}, 'Un appelant paniqué doit être rassuré avant de donner des informations fiables.'),
      el('li', {}, 'La situation peut évoluer pendant l\'appel (aggravation) : réagissez avec le bon conseil.'),
      el('li', {}, 'Une mauvaise localisation fait perdre du temps aux équipes : elles le signaleront à la radio.')),
    el('p', { class: 'muted small' }, 'Simulation fictive à but pédagogique. Les casernes, appelants et numéros (tranche 06 39 98 réservée à la fiction) sont inventés ; les adresses sont réelles (Base Adresse Nationale) mais les événements sont fictifs.')));
}

// =====================================================================
// Pause
// =====================================================================
let pausedAt = 0;
const btnHtml = (icon, txt) => `<span class="ico">${icon}</span><span class="lbl"> ${txt}</span>`;
// deux boutons séparés : « Stop appels » (le reste continue) et « Pause du jeu » (tout s'arrête)
function refreshPauseButtons() {
  const c = $('#btnCalls'), p = $('#btnPause'); if (!c || !p) return;
  const ch = G.callsPaused ? btnHtml('📞', 'Reprendre les appels') : btnHtml('📵', 'Stop appels');
  const ph = G.paused ? btnHtml('▶', 'Reprendre le jeu') : btnHtml('⏸', 'Pause du jeu');
  if (c.innerHTML !== ch) c.innerHTML = ch;
  if (p.innerHTML !== ph) p.innerHTML = ph;
  c.classList.toggle('on', !!G.callsPaused); p.classList.toggle('on', !!G.paused);
}
setInterval(refreshPauseButtons, 1000);
function toggleCalls() {
  if (!G.mode) { toast('La garde n\'a pas encore commencé : choisissez votre poste et un mode pour lancer les appels.', 'warn'); return; }
  if (G.callsPaused) { G.callsPaused = false; G.cafeUntil = 0; G.nextCallAt = Date.now() + 8000; toast('Les appels reprennent.', 'ok'); }
  else { G.callsPaused = true; toast('Plus de nouveaux appels. Les engins, la radio et les interventions continuent : vous pouvez gérer la radio tranquillement.', 'warn', 6000); }
  refreshPauseButtons(); renderIndicators();
}
function togglePause() {
  if (!G.mode) { toast('La garde n\'a pas encore commencé : choisissez votre poste et un mode pour lancer les appels.', 'warn'); return; }
  if (!G.paused) {
    G.paused = true; pausedAt = Date.now(); stopSpeaking(); stopRadioVoice(); refreshPauseButtons();
    toast('Jeu en pause : tout est arrêté. Appuyez sur « Reprendre le jeu » pour continuer.', 'warn');
    return;
  }  const d = Date.now() - pausedAt;
  for (const v of G.vehicles) { if (v.timer) v.timer.at += d; if (v.eta) v.eta += d; }
  for (const c of G.calls) {
    for (const k of ['firstRingAt', 'ringStart', 'pickupAt', 'holdAt', 'lastOperatorAt', 'lastCallerAt', 'sceneEndAt', 'onSceneAt', 'engageAt']) if (c[k]) c[k] += d;
    for (const t of c.sceneTimers || []) t.at += d;
    for (const e of c.events) if (e.firedAt) e.firedAt += d;
    for (const r of c.renforts) r.at += d;
  }
  if (G.nextCallAt) G.nextCallAt += d;
  G.paused = false; refreshPauseButtons();
}

// =====================================================================
// Liaisons
// =====================================================================
function bindUI() {
  for (const tabs of $$('.tabs')) {
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('.tab'); if (!b) return;
      const panel = tabs.parentElement;
      $$('.tab', tabs).forEach((t) => t.classList.toggle('active', t === b));
      $$(':scope > .tabpane', panel).forEach((p) => p.classList.toggle('active', p.dataset.pane === b.dataset.tab));
      if (b.dataset.tab === 'inter') renderInterventions();
      if (b.dataset.tab === 'canaux') renderChannels();
      if (b.dataset.tab === 'info') renderInfo();
      if (b.dataset.tab === 'hist') renderHistory();
      if (b.dataset.tab === 'loc') { renderLocExtract(); renderGeo(); }
      M.refreshSize();
    });
  }
  $('#inputRow').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#opInput').value; $('#opInput').value = ''; send(v); });
  $('#opInput').addEventListener('input', () => { if (voiceState.speaking) { /* l'opérateur coupe la parole */ } });
  $('#btnMic').addEventListener('click', toggleMic);
  if (!voiceState.sttSupported) { $('#btnMic').classList.add('unsupported'); $('#voiceHint').textContent = 'Micro indisponible dans ce navigateur : utilisez le clavier (Edge ou Chrome recommandés).'; }
  else { updateMicUI(); $('#voiceHint').textContent = 'Le micro s\'ouvrira automatiquement quand vous décrocherez. Un clic sur 🎙 le coupe.'; }
  // navigation téléphone
  document.body.dataset.view = 'appels';
  $$('#mnav button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  window.addEventListener('resize', () => M.refreshSize());
  $('#btnHold').addEventListener('click', () => { const c = activeCall(); if (!c) return; c.status === 'hold' ? resume(c.id) : hold(c.id); });
  $('#btnHangup').addEventListener('click', () => { const c = activeCall(); if (c) hangup(c.id); });
  // Revenir à l'écran du début (choix du poste et du mode), par exemple pour passer du SAMU aux pompiers
  $('#btnChangePoste').addEventListener('click', () => {
    if (!G.mode) { showStart(); return; }
    const open = G.calls.filter((c) => !c.closedAt).length;
    if (open && !confirm(`Revenir à l'écran du début ?\n\n${open} appel${open > 1 ? 's' : ''} ou intervention${open > 1 ? 's' : ''} en cours ${open > 1 ? 'seront arrêtés' : 'sera arrêté'} (les affaires déjà clôturées et votre progression sont gardées).`)) return;
    location.reload(); // repart proprement : le jeu rouvre l'écran du début
  });
  $('#btnRecall').addEventListener('click', () => { const c = activeCall(); if (c) doCallBack(c.id); });
  $('#btnJoker').addEventListener('click', () => { const m = R.useJoker(activeCall()); if (m) toast(m, 'ok', 8000); renderCallerBar(); });
  $('#btnExpress').addEventListener('click', () => { if (R.useExpress(activeCall())) toast('🚒 Renfort express : les engins que vous engagerez sur cet appel partiront tout de suite.', 'ok', 7000); renderCallerBar(); });
  $('#btnRewards').addEventListener('click', () => R.showRewards());
  $('#locForm').addEventListener('submit', (e) => { e.preventDefault(); $('#locQuery').dataset.auto = '0'; runSearch($('#locQuery').value); });
  $('#locQuery').addEventListener('input', () => { $('#locQuery').dataset.auto = '0'; });
  $('#typeFilter').addEventListener('change', renderFleet);
  $('#onlyDispo').addEventListener('change', renderFleet);
  $('#btnPropose').addEventListener('click', () => proposeMeans());
  $('#btnClearSel').addEventListener('click', clearSelection);
  $('#btnEngage').addEventListener('click', doEngage);
  $('#btnSendHelp').addEventListener('click', () => openWizard());
  $('#btnWizard').addEventListener('click', () => openWizard());
  $('#radioOnlyCall').addEventListener('change', renderRadio);
  $('#btnAckAll').addEventListener('click', () => { for (const m of G.radio) if (!m.ack) fleet.ackRadio(m.id); });
  $('#btnMeasure').addEventListener('click', (e) => { e.currentTarget.classList.toggle('active', M.toggleMeasure()); });
  $('#btnSectors').addEventListener('click', (e) => { e.currentTarget.classList.toggle('active', M.toggleSectors()); });
  $('#btnFocus').addEventListener('click', () => { const c = activeCall(); if (c?.location) M.focus([c.location.lat, c.location.lon], 15); else toast('Pas de localisation validée.', 'warn'); });
  $('#btnDash').addEventListener('click', showDashboard);
  $('#btnScen').addEventListener('click', showScenarios);
  $('#btnSettings').addEventListener('click', showSettings);
  $('#btnHelp').addEventListener('click', showHelp);
  $('#btnLayout').addEventListener('click', () => { if (isMobile()) { toast('La disposition se règle sur ordinateur.', 'warn'); return; } editLayout(); });
  initLayout();
  bus.on('layout', () => M.refreshSize());
  $('#btnPause').addEventListener('click', togglePause);
$('#btnCalls').addEventListener('click', toggleCalls);
$('#btnMcHist').addEventListener('click', () => openArchive('mc'));
$('#btnRadioHist').addEventListener('click', () => openArchive('radio'));
showPastMainCourante(); try { renderRadio(); } catch { /* radio pas encore prête */ }
  $('#btnRadioVoice').addEventListener('click', toggleRadioVoice);
  $('#btnCallNow').addEventListener('click', () => { unlockAudio(); if (!G.mode) { toast('Lancez d\'abord une mission (🎬).', 'warn'); return; } if (G.mode !== 'libre') { G.mode = 'libre'; } callNow(); refreshPauseButtons(); });
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && (G.mode || (startShown && !startOpen()))) { hideModal(); showNextEval(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F2') { e.preventDefault(); toggleMic(); }
    if (e.key === 'F4') { e.preventDefault(); const r = G.calls.find((c) => c.status === 'ringing'); if (r) doPickup(r.id); }
    // raccourcis du poste (affichés dans la barre d'état en bas de l'écran)
    const c = activeCall();
    if (e.key === 'F6') { e.preventDefault(); if (c?.status === 'active') hold(c.id); else if (c?.status === 'hold') { resume(c.id); autoMic(); } }
    if (e.key === 'F7') { e.preventDefault(); bus.emit('goto-loc'); setTimeout(() => $('#locQuery')?.focus(), 50); }
    if (e.key === 'F8') { e.preventDefault(); if (c) openWizard(); }
    if (e.key === 'F9') { e.preventDefault(); if (c && ['active', 'hold'].includes(c.status)) hangup(c.id); }
    if (e.key === 'F10') { e.preventDefault(); if (c && ['ended', 'missed'].includes(c.status)) bus.emit('fiche:done', c); }
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden') && (G.mode || (startShown && !startOpen()))) { hideModal(); showNextEval(); }
  });
  document.addEventListener('click', unlockAudio, { once: true });
}

// Exposé pour les tests automatisés dans le navigateur
window.U18 = { G, fleet, newCall, pickup, operatorSays, confirmLocation, locateCaller, engage, hangup, close, evaluate, sim, startMode, openWizard, informService };

boot();
