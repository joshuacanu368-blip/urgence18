// Fiche de traitement de l'alerte (identification, compléments, qualification 3 niveaux, raccourcis, gravité)
import { $, el, esc, bus, fmtTime, fmtDuration } from './util.js';
import { QUALIF, GRAVITE, SHORTCUTS, BASE_MOYENS } from './data/qualif.js';
import { posteServices, serviceOf, SERVICES } from './data/stations.js';

let current = null;

// Moyens proposés à partir de la fiche (motif + raccourcis)
// (seulement ce que le poste engage lui-même ; le reste est demandé au service partenaire)
export function proposedMeans(t, poste = '112') {
  const svc = posteServices(poste);
  return Object.fromEntries(Object.entries(allMeans(t)).filter(([ty]) => svc.includes(serviceOf(ty))));
}
// Services partenaires à informer d'après la fiche (ex. : au 17, une victime blessée -> 15 ou 18)
export function partnerServices(t, poste = '112') {
  const svc = posteServices(poste);
  return [...new Set(Object.keys(allMeans(t)).map(serviceOf).filter((s) => !svc.includes(s)))];
}
function allMeans(t) {
  const out = { ...(BASE_MOYENS[t.motif] || {}) };
  for (const id of t.shortcuts) {
    const sc = SHORTCUTS.find((s) => s.id === id);
    for (const [ty, n] of Object.entries(sc?.add || {})) {
      // ajout raisonné : on cumule les VSAV/CCF, on plafonne le reste à la valeur la plus haute
      out[ty] = ['VSAV', 'CCF'].includes(ty) ? (out[ty] || 0) + n : Math.max(out[ty] || 0, n);
    }
  }
  return out;
}

const field = (key, label, attrs = {}) => {
  const t = current.ticket;
  const input = el(attrs.textarea ? 'textarea' : 'input', { id: `t_${key}`, value: t[key] ?? '', placeholder: attrs.ph || '', readonly: attrs.ro || null, maxlength: 200 });
  if (attrs.textarea) input.value = t[key] || '';
  input.addEventListener('input', () => { t[key] = input.value; current.typingAt = Date.now(); bus.emit('ticket:change', current); });
  return el('div', { class: `f ${attrs.full ? 'full' : ''}` }, el('label', { for: `t_${key}` }, label), input);
};

function select(key, label, options, onChange) {
  const t = current.ticket;
  const s = el('select', { id: `t_${key}` }, el('option', { value: '' }, '— choisir —'), ...options.map((o) => el('option', { value: o, selected: t[key] === o || null }, o)));
  s.addEventListener('change', () => { t[key] = s.value; onChange && onChange(); bus.emit('ticket:change', current); });
  return el('div', { class: 'f full' }, el('label', { for: `t_${key}` }, label), s);
}

export function renderTicket(call) {
  current = call;
  const box = $('#ticket');
  box.innerHTML = '';
  if (!call) { box.append(el('div', { class: 'empty' }, 'Sélectionnez un appel.')); $('#ticketNum').textContent = ''; return; }
  const t = call.ticket;
  $('#ticketNum').textContent = `N° ${call.num}`;

  // ----- Identification -----
  const id = el('fieldset', {}, el('legend', {}, 'Identification'),
    el('div', { class: 'grid2' },
      field('nom', 'Nom de l\'appelant', { ph: 'Demander le nom' }),
      field('tel', 'Numéro (fictif)', { ro: true }),
      el('div', { class: 'f' }, el('label', {}, 'Heure d\'appel'), el('input', { readonly: true, value: fmtTime(call.firstRingAt) })),
      el('div', { class: 'f' }, el('label', {}, 'Durée de communication'), el('input', { readonly: true, id: 't_duree', value: call.pickupAt ? fmtDuration(((call.endAt || Date.now()) - call.pickupAt) / 1000) : '—' })),
      field('adresse', 'Adresse (validée sur la carte)', { full: true, ro: true, ph: 'Onglet Localisation → valider' }),
      field('commune', 'Commune', { ro: true }), field('cp', 'Code postal', { ro: true }),
      field('gps', 'Coordonnées GPS', { full: true, ro: true }),
      el('div', { class: 'f full' }, el('button', { type: 'button', class: `btn ${call.location ? '' : 'primary'} addr-btn`, onclick: () => bus.emit('goto-loc') }, call.location ? '📍 Modifier la localisation' : '📍 Rechercher et valider l\'adresse')),
    ));
  // ----- Compléments -----
  const comp = el('fieldset', {}, el('legend', {}, 'Compléments d\'adresse'),
    el('div', { class: 'grid3' },
      field('etage', 'Étage'), field('appartement', 'Appartement'), field('digicode', 'Digicode'),
      field('interphone', 'Interphone'), field('repere', 'Point de repère', {}), field('acces', 'Accès'),
    ));
  // ----- Qualification -----
  const doms = Object.keys(QUALIF);
  const cats = t.domaine ? Object.keys(QUALIF[t.domaine]) : [];
  const mots = t.domaine && t.categorie ? QUALIF[t.domaine][t.categorie] || [] : [];
  const rerender = () => renderTicket(call);
  const scGrid = el('div', { class: 'shortcuts' }, ...SHORTCUTS.map((sc) => {
    const on = t.shortcuts.includes(sc.id);
    return el('button', { type: 'button', class: `sc ${on ? 'on' : ''}`, title: sc.title, onclick: () => toggleShortcut(call, sc) }, el('span', {}, sc.icon), sc.label);
  }));
  const grav = el('div', { class: 'grav' }, ...GRAVITE.slice(1).map((g, i) => el('button', { type: 'button', title: g, class: `g${i + 1} ${t.gravite === i + 1 ? 'on' : ''}`, onclick: () => { t.gravite = t.gravite === i + 1 ? 0 : i + 1; rerender(); bus.emit('ticket:change', call); } }, String(i + 1))));
  const means = proposedMeans(t, call.poste);
  const partners = partnerServices(t, call.poste);
  const meansTxt = Object.entries(means).map(([ty, n]) => `${n} ${ty}`).join(' + ');
  const qual = el('fieldset', {}, el('legend', {}, 'Qualification'),
    select('domaine', 'Niveau 1 — Domaine', doms, () => { t.categorie = ''; t.motif = ''; rerender(); }),
    select('categorie', 'Niveau 2 — Catégorie', cats, () => { t.motif = ''; rerender(); }),
    select('motif', 'Niveau 3 — Motif', mots, rerender),
    el('div', { class: 'grid2', style: 'margin-top:5px' },
      field('victimes', 'Nombre de victimes', { ph: 'ex : 1' }), field('vehicules', 'Véhicules impliqués', { ph: 'ex : 1 VL' })),
    el('div', { class: 'f full', style: 'margin-top:5px' }, el('label', {}, `Gravité simulée — ${GRAVITE[t.gravite]}`), grav),
    el('div', { class: 'f full', style: 'margin-top:6px' }, el('label', {}, 'Raccourcis'), scGrid),
    t.risques.length ? el('div', { class: 'risk-tags' }, ...t.risques.map((r) => el('span', {}, r))) : null,
    el('div', { style: 'margin-top:6px' }, field('infos', 'Informations complémentaires', { textarea: true, full: true, ph: 'Risques particuliers, observations…' })),
    meansTxt ? el('div', { class: 'propose' }, el('b', {}, 'Moyens suggérés : '), meansTxt, ' ',
      el('button', { type: 'button', class: 'btn sm', onclick: () => bus.emit('propose', { call, means }) }, 'Sélectionner')) : null,
    partners.length ? el('div', { class: 'propose partners' }, el('b', {}, 'Autres services concernés : '),
      ...partners.map((s) => (call.informed?.has(s)
        ? el('span', { class: 'tag ok' }, `✔ ${SERVICES[s].num} informé`)
        : el('button', { type: 'button', class: 'btn sm warn', onclick: () => bus.emit('inform', { call, svc: s }) }, `📞 Informer le ${SERVICES[s].num} (${SERVICES[s].label})`)))) : null,
  );
  box.append(id, comp, qual);
}

function toggleShortcut(call, sc) {
  const t = call.ticket;
  const on = t.shortcuts.includes(sc.id);
  if (on) {
    t.shortcuts = t.shortcuts.filter((x) => x !== sc.id);
    t.risques = t.risques.filter((r) => r !== sc.title);
    if (sc.id === 'VL' || sc.id === 'PL') t.vehicules = t.vehicules.replace(new RegExp(`\\s*\\+?\\s*1 ${sc.id}`), '').trim();
  } else {
    t.shortcuts.push(sc.id);
    if (!t.risques.includes(sc.title)) t.risques.push(sc.title);
    if (sc.gravite && t.gravite < sc.gravite) t.gravite = sc.gravite;
    if (sc.id === 'VL' || sc.id === 'PL') t.vehicules = [t.vehicules, `1 ${sc.id}`].filter(Boolean).join(' + ');
    if (sc.id === 'nombreuses' && (!t.victimes || +t.victimes < 5)) t.victimes = '5+';
    if (sc.id === 'secteur' && !t.acces) t.acces = 'Secteur difficile d\'accès';
    if (sc.id === 'electrique' && !/électrique/i.test(t.infos)) t.infos = (t.infos ? t.infos + '\n' : '') + 'Risque électrique signalé : prévenir le gestionnaire de réseau.';
  }
  renderTicket(call);
  bus.emit('ticket:change', call);
}

export function refreshDuration() {
  if (!current) return;
  const d = document.getElementById('t_duree');
  if (d && current.pickupAt) d.value = fmtDuration(((current.endAt || Date.now()) - current.pickupAt) / 1000);
}
export const ticketCall = () => current;
