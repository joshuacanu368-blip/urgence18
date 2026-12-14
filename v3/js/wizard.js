// Assistant « Envoyer des secours » : 3 étapes guidées, faisables au doigt sur téléphone.
//   1. Où ?   — adresse détectée dans la conversation, recherche, « C'est ici ».
//   2. Quoi ? — motifs suggérés d'après les mots de l'appelant, ou recherche dans la liste.
//   3. Qui ?  — véhicules les plus proches pré-cochés, services partenaires à prévenir, « Engager maintenant ».
import { $, el, esc, bus, norm, haversine, fmtDist, toast } from './util.js';
import { G, activeCall, confirmLocation, engage, informService, locateCaller } from './game.js';
import * as fleet from './fleet.js';
import { extractAddress, searchAddress, CITY } from './location.js';
import { proposedMeans, partnerServices, renderTicket } from './ticket.js';
import { QUALIF } from './data/qualif.js';
import { VEHICLE_TYPES, SERVICES, POSTES, baseType } from './data/stations.js';

// motif -> [domaine, catégorie]
const MOTIFS = [];
for (const [dom, cats] of Object.entries(QUALIF)) for (const [cat, mots] of Object.entries(cats)) for (const m of mots) MOTIFS.push({ dom, cat, m });

// Mots de l'appelant -> motifs probables
const HINTS = [
  [/feu|flamme|brul|fumee|incendie/, ['Feu d\'appartement', 'Feu de maison', 'Feu de cuisine', 'Feu de véhicule', 'Feu de végétation', 'Feu de poubelle']],
  [/poitrine|serre|malaise|pas bien|douleur/, ['Malaise', 'Douleur thoracique']],
  [/respire plus|respire pas|repond plus|effondre|bouge plus/, ['Arrêt cardio-respiratoire', 'Perte de connaissance']],
  [/respir|etouff|souffle/, ['Difficultés respiratoires', 'Détresse respiratoire']],
  [/tombe|chute|glisse/, ['Chute / accident domestique', 'Chute sur la voie publique']],
  [/accident|percute|collision|voiture|moto|scooter|camion/, ['Accident de circulation', 'Accident de circulation (dégâts matériels)']],
  [/tire|tir|coups de feu|rafale|fusil/, ['Attaque armée / tuerie de masse', 'Individu menaçant / armé']],
  [/arme|pistolet|couteau/, ['Individu menaçant / armé', 'Vol à main armée', 'Agression sur la voie publique']],
  [/otage|retient|sequestr|enferme les gens|ferme les portes/, ['Prise d\'otage / séquestration']],
  [/cambriol|entres? chez|dans ma maison|vitre|fouillent/, ['Cambriolage en cours']],
  [/mon mari|conjoint|m a frappe|il m a|violent/, ['Violences intrafamiliales']],
  [/agress|frappe|vol(e|er) (son|mon) sac/, ['Agression sur la voie publique']],
  [/bagarre|se battent|rixe|ca se bat/, ['Rixe']],
  [/braqu|la caisse/, ['Vol à main armée']],
  [/bouche|de travers|n arrive plus a parler|bras/, ['Accident vasculaire cérébral']],
  [/noy|dans l eau|nage|piscine|riviere|canal/, ['Personne en difficulté dans l\'eau', 'Noyade']],
  [/accouch|contraction|perdu les eaux|bebe arrive/, ['Accouchement imminent']],
  [/gaz/, ['Fuite de gaz']], [/arbre/, ['Arbre tombé']], [/inond|eau partout/, ['Inondation', 'Fuite d\'eau']],
  [/monoxyde|chaudiere|mal a la tete tous/, ['Intoxication au monoxyde de carbone']],
  [/blesse|saigne|sang/, ['Hémorragie grave', 'Blessé dans un lieu public']],
  [/suicide|en finir|sauter/, ['Détresse psychologique']],
  [/coince|bloque|ascenseur/, ['Personne bloquée']], [/guepe|frelon|essaim/, ['Nid d\'insectes']],
];

function suggestMotifs(call) {
  const txt = norm(call.transcript.filter((m) => m.who === 'caller').map((m) => m.text).join(' ')).replace(/['’]/g, ' ');
  const score = new Map();
  for (const [re, list] of HINTS) if (re.test(txt)) list.forEach((m, i) => score.set(m, (score.get(m) || 0) + 3 - Math.min(2, i * 0.5)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => MOTIFS.find((x) => x.m === m)).filter(Boolean).slice(0, 6);
}

let step = 1;
let callRef = null;
const card = () => $('#modalCard');
function open(content) { card().innerHTML = ''; card().append(content); $('#modal').classList.remove('hidden'); }
function closeW() { $('#modal').classList.add('hidden'); callRef = null; }

export function openWizard(call = activeCall()) {
  if (!call) { toast('Sélectionnez d\'abord un appel.', 'warn'); return; }
  if (call.closedAt) { toast('Cette affaire est clôturée.', 'warn'); return; }
  callRef = call;
  step = !call.location ? 1 : !call.ticket.motif ? 2 : 3;
  render();
}
// la conversation continue pendant l'assistant : l'étape 1 se met à jour si l'appelant donne l'adresse
bus.on('call:line', ({ call }) => { if (callRef && call.id === callRef.id && step === 1 && !$('#modal').classList.contains('hidden')) refreshExtract(); });

function header() {
  const c = callRef;
  const done = [!!c.location, !!c.ticket.motif, c.engaged.length > 0];
  const names = ['📍 Où ?', '📝 Quoi ?', '🚒 Qui ?'];
  return el('div', {},
    el('button', { class: 'btn ghost close', onclick: closeW }, '✕'),
    el('h2', {}, '🚨 Envoyer des secours'),
    el('div', { class: 'wz-steps' }, ...names.map((n, i) => el('button', { class: `wz-step ${step === i + 1 ? 'cur' : ''} ${done[i] ? 'done' : ''}`, onclick: () => { step = i + 1; render(); } }, `${done[i] ? '✔ ' : `${i + 1}. `}${n}`))),
    el('p', { class: 'muted small' }, `Appel ${c.num} — vous pouvez continuer à parler à l'appelant pendant ce temps (micro ou clavier).`));
}

function render() {
  if (!callRef) return;
  const body = step === 1 ? stepWhere() : step === 2 ? stepWhat() : stepWho();
  open(el('div', { class: 'wizard' }, header(), body));
  if (step === 1) refreshExtract(true);
}

// ---------------- Étape 1 : où ? ----------------
let lastQuery = '';
function stepWhere() {
  const c = callRef;
  const input = el('input', { id: 'wzQuery', type: 'text', placeholder: `Ex : 12 rue de la République ${CITY?.nom || ''}`.trim(), autocomplete: 'off' });
  return el('div', {},
    c.location ? el('div', { class: 'wz-ok' }, '✔ Adresse validée : ', el('b', {}, c.location.label), ' ', el('button', { class: 'btn ok', onclick: () => { step = 2; render(); } }, 'Continuer ➜')) : null,
    el('h3', {}, c.location ? 'Changer l\'adresse' : 'Où faut-il envoyer les secours ?'),
    el('div', { id: 'wzExtract', class: 'muted small' }, 'Analyse de la conversation…'),
    el('form', { class: 'wz-search', onsubmit: (e) => { e.preventDefault(); search(input.value); } }, input, el('button', { class: 'btn primary' }, '🔎 Chercher')),
    el('div', { id: 'wzResults' }),
    geoRow(c),
    el('p', { class: 'muted small' }, 'Astuce : demandez « Quelle est l\'adresse exacte, avec la commune ? » puis « Je relis : … c\'est bien ça ? »'));
}
// L'appelant ne connaît pas l'adresse ? On localise son téléphone.
function geoRow(c) {
  const g = c.geoloc;
  let inner;
  if (!g) inner = [el('button', { class: 'btn', onclick: () => locateCaller(c) }, '📡 Il ne sait pas où il est ? Localiser son téléphone')];
  else if (g.pending) inner = [el('span', { class: 'geo-wait' }, '📡 Localisation du téléphone en cours…')];
  else {
    const q = `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`;
    inner = [el('div', {}, el('b', {}, `📡 Téléphone localisé (${g.source})`), ` — précision ±${g.acc >= 1000 ? `${(g.acc / 1000).toFixed(1)} km` : `${g.acc} m`}`),
      el('button', { class: 'btn sm primary', onclick: () => { const i = $('#wzQuery'); if (i) i.value = q; search(q); } }, '🔎 Adresse la plus proche de cette position')];
  }
  return el('div', { id: 'wzGeo', class: `geo-box ${g && !g.pending ? 'geo-res' : ''} ${g?.acc > 300 ? 'lo' : ''}` }, ...inner);
}
bus.on('call:geoloc', (c) => { const box = $('#wzGeo'); if (box && c === callRef) box.replaceWith(geoRow(c)); });

function refreshExtract(first = false) {
  const c = callRef; const box = $('#wzExtract'); if (!c || !box) return;
  const ex = extractAddress(c.transcript.filter((m) => m.who === 'caller').map((m) => m.text));
  const q = ex.gps ? ex.gps.map((x) => x.toFixed(5)).join(', ') : ex.query;
  if (!q) { box.textContent = 'L\'appelant n\'a pas encore donné d\'adresse. Demandez-la-lui, elle apparaîtra ici automatiquement.'; return; }
  box.innerHTML = '';
  box.append('Entendu dans la conversation : ', el('b', {}, q));
  const input = $('#wzQuery');
  if (input && (!input.value || input.value === lastQuery)) input.value = q;
  if (q !== lastQuery || first) { lastQuery = q; search(q); }
}
async function search(q) {
  q = (q || '').trim(); if (!q) return;
  const box = $('#wzResults'); if (!box) return;
  box.innerHTML = '<div class="muted">Recherche…</div>';
  try {
    const r = await searchAddress(q);
    if (!$('#wzResults')) return;
    box.innerHTML = '';
    if (!r.results.length) { box.append(el('div', { class: 'muted' }, 'Aucun résultat : demandez la commune, un numéro ou un point de repère.')); return; }
    const close = r.results.length > 1 && r.results[0].score - (r.results[1].score || 0) < 0.08;
    if (close) box.append(el('div', { class: 'small', style: 'color:var(--orange)' }, '⚠ Plusieurs adresses possibles : faites préciser l\'appelant (commune, code postal).'));
    for (const res of r.results.slice(0, 5)) {
      box.append(el('div', { class: 'wz-res' },
        el('div', {}, el('b', {}, res.label), el('br'), el('small', { class: 'muted' }, `${res.type === 'housenumber' ? 'Adresse précise' : res.type === 'street' ? 'Rue entière' : res.type === 'gps' ? 'Point GPS' : 'Lieu'} · fiabilité ${Math.round((res.score || 0) * 100)} %`)),
        el('button', { class: 'btn ok big', onclick: () => { confirmLocation(callRef, res); toast('Adresse validée.', 'ok'); step = callRef.ticket.motif ? 3 : 2; render(); } }, '✔ C\'est ici')));
    }
  } catch (e) { box.innerHTML = `<div class="muted">Erreur : ${esc(e.message)}</div>`; }
}

// ---------------- Étape 2 : quoi ? ----------------
function setMotif(x) {
  const t = callRef.ticket;
  Object.assign(t, { domaine: x.dom, categorie: x.cat, motif: x.m });
  renderTicket(callRef);
  bus.emit('ticket:change', callRef);
  step = 3; render();
}
function stepWhat() {
  const c = callRef;
  const sug = suggestMotifs(c);
  const list = el('div', { class: 'wz-motifs' });
  const input = el('input', { type: 'text', placeholder: 'Tapez un mot : feu, malaise, arme, accident…', autocomplete: 'off' });
  const fill = () => {
    const q = norm(input.value);
    list.innerHTML = '';
    const items = MOTIFS.filter((x) => !q || norm(`${x.m} ${x.cat} ${x.dom}`).includes(q)).slice(0, q ? 30 : 0);
    for (const x of items) list.append(motifBtn(x));
  };
  input.addEventListener('input', fill);
  return el('div', {},
    c.ticket.motif ? el('div', { class: 'wz-ok' }, '✔ Motif : ', el('b', {}, c.ticket.motif), ' ', el('button', { class: 'btn ok', onclick: () => { step = 3; render(); } }, 'Continuer ➜')) : null,
    el('h3', {}, 'Que se passe-t-il ?'),
    sug.length ? el('div', {}, el('div', { class: 'muted small' }, 'D\'après ce que dit l\'appelant :'), el('div', { class: 'wz-motifs' }, ...sug.map(motifBtn)))
      : el('div', { class: 'muted small' }, 'Pas encore assez d\'informations : demandez « Que se passe-t-il ? », ou cherchez ci-dessous.'),
    el('div', { class: 'wz-search' }, input), list);
}
const motifBtn = (x) => el('button', { class: 'btn wz-motif', onclick: () => setMotif(x) }, el('b', {}, x.m), el('small', {}, `${x.dom} › ${x.cat}`));

// ---------------- Étape 3 : qui ? ----------------
let picked = new Set();
function stepWho() {
  const c = callRef;
  if (!c.location) return el('div', {}, el('p', {}, 'Il faut d\'abord valider l\'adresse.'), el('button', { class: 'btn primary', onclick: () => { step = 1; render(); } }, '📍 Valider l\'adresse'));
  const target = [c.location.lat, c.location.lon];
  const means = proposedMeans(c.ticket, c.poste);
  picked = new Set();
  const rows = [];
  const already = {};
  for (const id of c.engaged) { const b = baseType(fleet.vehicle(id).type); already[b] = (already[b] || 0) + 1; }
  for (const [type, n] of Object.entries(means)) {
    const cands = fleet.nearestAvailable(type, target);
    for (let i = 0; i < n - (already[type] || 0); i++) {
      const x = cands.find((k) => !picked.has(k.v.id));
      if (x) { picked.add(x.v.id); rows.push(x); } else rows.push({ missing: type });
    }
  }
  const extraSel = el('select', {}, el('option', { value: '' }, '+ Ajouter un autre véhicule…'),
    ...Object.keys(VEHICLE_TYPES).filter((t) => POSTES[c.poste].services.includes(VEHICLE_TYPES[t].service)).map((t) => el('option', { value: t }, `${t} — ${VEHICLE_TYPES[t].label}`)));
  const listBox = el('div', { class: 'wz-veh' });
  const drawRows = () => {
    listBox.innerHTML = '';
    if (!rows.length) listBox.append(el('div', { class: 'muted' }, c.engaged.length ? 'Les moyens proposés sont déjà engagés. Vous pouvez en ajouter.' : 'Aucun moyen proposé pour ce motif : ajoutez-en ci-dessous.'));
    for (const r of rows) {
      if (r.missing) { listBox.append(el('div', { class: 'wz-vrow miss' }, `⚠ Aucun ${r.missing} disponible`)); continue; }
      const v = r.v;
      const cb = el('input', { type: 'checkbox', checked: picked.has(v.id) || null });
      cb.addEventListener('change', () => { cb.checked ? picked.add(v.id) : picked.delete(v.id); go.textContent = label(); go.disabled = !picked.size; });
      listBox.append(el('label', { class: 'wz-vrow' }, cb, el('b', {}, v.id), el('span', { class: 'muted' }, ` ${VEHICLE_TYPES[v.type].label} · ${fmtDist(r.d)}`)));
    }
  };
  extraSel.addEventListener('change', () => {
    const t = extraSel.value; if (!t) return;
    const x = fleet.nearestAvailable(t, target).find((k) => !picked.has(k.v.id) && !rows.some((r) => r.v?.id === k.v.id));
    if (x) { picked.add(x.v.id); rows.push(x); } else toast(`Aucun ${t} disponible.`, 'err');
    extraSel.value = ''; drawRows(); go.textContent = label(); go.disabled = !picked.size;
  });
  const label = () => `🚨 Engager maintenant (${picked.size})`;
  const go = el('button', { class: 'btn danger big', disabled: !picked.size || null, onclick: () => {
    const ids = [...picked];
    for (const id of ids) { const v = fleet.vehicle(id); if (v?.status === 'selection') v.status = 'dispo'; }
    if (engage(c, ids)) { toast(`${ids.length} moyen(s) engagé(s). Pensez à dire à l'appelant que les secours arrivent.`, 'ok', 6000); closeW(); bus.emit('fleet:update'); }
  } }, label());
  drawRows();
  const partners = partnerServices(c.ticket, c.poste);
  return el('div', {},
    el('div', { class: 'wz-ok' }, '📍 ', el('b', {}, c.location.label), ' — ', c.ticket.motif || 'motif non choisi'),
    el('h3', {}, 'Moyens proposés (les plus proches)'), listBox, el('div', { class: 'wz-search' }, extraSel),
    partners.length ? el('div', { class: 'wz-partners' }, el('h3', {}, 'Prévenir aussi'),
      ...partners.map((s) => (c.informed.has(s) ? el('span', { class: 'tag ok' }, `✔ ${SERVICES[s].num} informé`)
        : el('button', { class: 'btn warn', onclick: (e) => { informService(c, s); e.currentTarget.replaceWith(el('span', { class: 'tag ok' }, `✔ ${SERVICES[s].num} informé`)); } }, `📞 Informer le ${SERVICES[s].num} — ${SERVICES[s].label}`)))) : null,
    el('div', { style: 'text-align:right;margin-top:12px' }, go));
}
