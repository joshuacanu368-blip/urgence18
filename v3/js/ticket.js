// Fiche de traitement de l'alerte (identification, compléments, qualification 3 niveaux, raccourcis, gravité)
import { $, el, esc, bus, fmtTime, fmtDuration } from './util.js';
import { QUALIF, GRAVITE, SHORTCUTS, BASE_MOYENS } from './data/qualif.js';
import { posteServices, serviceOf, SERVICES } from './data/stations.js';
import { ADVICE_LABELS } from './dialogue.js';

let current = null, lastLinked = null;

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

function select(key, label, options, onChange, full = true) {
  const t = current.ticket;
  const s = el('select', { id: `t_${key}` }, el('option', { value: '' }, '— choisir —'), ...options.map((o) => el('option', { value: o, selected: t[key] === o || null }, o)));
  s.addEventListener('change', () => { t[key] = s.value; onChange && onChange(); bus.emit('ticket:change', current); });
  return el('div', { class: `f ${full ? 'full' : ''}` }, el('label', { for: `t_${key}` }, label), s);
}

// Listes des cases à choix de la fiche
export const FICHE = {
  qualite: ['Victime elle-même', 'Proche / famille', 'Témoin', 'Voisin', 'Professionnel (vigile, soignant…)', 'Passant', 'Autre'],
  langue: ['Normale', 'Difficultés d\'élocution', 'Langue étrangère', 'Malentendant', 'Appelant caché / chuchote', 'Appelant très agité'],
  rappel: ['Oui', 'Non', 'Numéro masqué'],
  lieuType: ['Domicile', 'Voie publique', 'Route / autoroute', 'Établissement recevant du public', 'Entreprise / chantier', 'Établissement scolaire', 'Établissement de santé / EHPAD', 'Espace naturel', 'Cours d\'eau / plan d\'eau'],
  sexe: ['Homme', 'Femme', 'Inconnu'],
  conscience: ['Consciente', 'Obnubilée / confuse', 'Inconsciente', 'Inconnue'],
  respiration: ['Normale', 'Difficile', 'Absente / anormale', 'Inconnue'],
  saignement: ['Aucun', 'Léger', 'Abondant', 'Inconnu'],
  danger: ['Aucun danger connu', 'Danger maîtrisé', 'Danger persistant', 'Inconnu'],
  ouiNon: ['Oui', 'Non', 'Inconnu'],
  arme: ['Aucune', 'Arme blanche (couteau…)', 'Arme à feu', 'Objet contondant', 'Inconnue'],
  fuiteMoyen: ['Toujours sur place', 'À pied', 'Voiture', 'Deux-roues', 'Inconnu'],
  blesses: ['Aucun', 'Blessé(s) léger(s)', 'Blessé(s) grave(s)', 'Inconnu'],
  faitsEtat: ['En cours', 'Vient de se produire', 'Terminés depuis un moment'],
  circulation: ['Normale', 'Pâle, sueurs', 'Hémorragie', 'Arrêt cardiaque', 'Inconnue'],
  intensite: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
  gestes: ['Aucun', 'Mise en PLS', 'Massage cardiaque', 'Défibrillateur posé', 'Compression d\'une plaie', 'Autre'],
  propagation: ['Aucune', 'Locale', 'Vers d\'autres pièces / bâtiments', 'Fumées dans les parties communes', 'Inconnue'],
  energies: ['Rien à signaler', 'Odeur de gaz', 'Risque électrique', 'Gaz et électricité coupés', 'Inconnu'],
};
const STATUS_TXT = { ringing: 'SONNE', active: 'EN LIGNE', hold: 'EN ATTENTE', ended: 'RACCROCHÉ', missed: 'MANQUÉ' };
const blankTicket = () => ({ nom: '', tel: '', adresse: '', commune: '', cp: '', gps: '', etage: '', appartement: '', digicode: '', interphone: '', repere: '', acces: '', domaine: '', categorie: '', motif: '', victimes: '', gravite: 0, risques: [], vehicules: '', infos: '', shortcuts: [] });

export function renderTicket(call) {
  const box = $('#ticket');
  box.innerHTML = '';
  box.classList.toggle('blank', !call);
  // Pas d'appel : une fiche neuve, vierge, prête pour le prochain appel
  if (!call) {
    current = { ticket: blankTicket(), blank: true };
    $('#ticketNum').textContent = 'Fiche vierge';
    box.append(el('div', { class: 'fiche-blank-note' }, 'Nouvelle fiche — elle s\'ouvrira au prochain appel décroché. Son type (pompiers, police ou secours médical) suit tout seul la nature de l\'appel que vous choisirez.'));
    box.querySelectorAll('input, select, textarea, button').forEach((x) => { x.disabled = true; });
    return;
  }
  // Appel rattaché à une affaire : on complète la fiche de cette affaire (une seule fiche pour tous les appels)
  if (call.linkedCall) { lastLinked = call; call = call.linkedCall; } else if (lastLinked?.linkedCall !== call || lastLinked.closedAt) lastLinked = null;
  current = call;
  $('#ticketNum').textContent = `N° ${call.num}`;
  if (lastLinked) box.append(el('div', { class: 'fiche-linked' }, `🔗 Appel du ${lastLinked.caller.phone} rattaché à cette affaire : vous complétez la même fiche.`));
  else if (call.linked?.length) box.append(el('div', { class: 'fiche-linked' }, `🔗 ${call.linked.length + 1} appels pour cette affaire (fiche commune).`));
  // Le type de fiche (pompiers, police ou secours médical) suit tout seul la nature choisie : plus besoin de le choisir
  call.ticket.ficheType = ficheTypeFor(call.ticket, call.poste);
  box.append(statusStrip(call), typeBar(call), ...sections(call), transmission(call));
}

// ----- Types de fiche : chacun a ses propres rubriques -----
export const FICHE_TYPES = {
  pompiers: { label: 'Pompiers', num: '18', icon: '🚒', desc: 'Incendie, accident, personne blessée ou en difficulté, opérations diverses', domains: ['Incendie', 'Secours à personne', 'Opérations diverses'] },
  police: { label: 'Police / gendarmerie', num: '17', icon: '🚓', desc: 'Agression, vol, cambriolage, violences, menace, trouble à l\'ordre public', domains: ['Police / gendarmerie'] },
  secours: { label: 'Secours médical', num: '15', icon: '🚑', desc: 'Malaise, douleur, détresse vitale, accouchement — bilan médical détaillé', domains: ['Aide médicale urgente', 'Secours à personne'] },
};
const SUGGEST = { 18: 'pompiers', 17: 'police', 15: 'secours' };
const DOMAIN_TYPE = { 'Incendie': 'pompiers', 'Opérations diverses': 'pompiers', 'Police / gendarmerie': 'police', 'Aide médicale urgente': 'secours' };
// Type de fiche d'après la nature (niveau 1) ; sans nature choisie : celui du poste
export function ficheTypeFor(t, poste) {
  if (DOMAIN_TYPE[t.domaine]) return DOMAIN_TYPE[t.domaine];
  if (t.domaine === 'Secours à personne') return String(poste) === '15' ? 'secours' : 'pompiers';
  return SUGGEST[poste] || 'pompiers';
}
function typeBar(call) {
  const ft = FICHE_TYPES[call.ticket.ficheType];
  return el('div', { class: `fiche-type ft-${call.ticket.ficheType}` }, el('span', {}, `${ft.icon} Fiche ${ft.label.toUpperCase()}`),
    el('small', { class: 'muted' }, call.ticket.domaine ? (call.ticket._auto?.nature && call.ticket._auto.motif === call.ticket.motif ? 'selon la nature reconnue automatiquement — vous pouvez la changer' : 'selon la nature choisie') : 'elle changera toute seule dès que l\'appelant aura expliqué ce qui se passe'));
}
// Mise à jour de l'état et de la transmission sans redessiner les cases (on ne gêne pas une saisie en cours)
export function refreshFicheMeta(call) {
  if (!call || current !== call) return;
  const box = $('#ticket');
  box.querySelector('.fiche-status')?.replaceWith(statusStrip(call));
  box.querySelector('.fiche-trans')?.replaceWith(transmission(call));
}

// Bandeau d'état en haut de la fiche
function statusStrip(call) {
  const st = call.status;
  return el('div', { class: `fiche-status s-${st}` },
    el('span', { class: 'fs-state' }, STATUS_TXT[st] || st),
    el('span', {}, `Appel ${fmtTime(call.firstRingAt)}`),
    el('span', {}, `Comm. ${call.pickupAt ? fmtDuration(((call.endAt || Date.now()) - call.pickupAt) / 1000) : '—'}`),
    el('span', { class: call.location ? 'ok' : 'warn' }, call.location ? 'Localisation validée' : 'Localisation à valider'),
    el('span', { class: call.engaged.length ? 'ok' : '' }, call.engaged.length ? `${call.engaged.length} moyen(s) engagé(s)` : 'Aucun moyen'));
}

function sections(call) {
  const t = call.ticket, blank = !!call.blank;
  // ----- 1. Requérant -----
  const req = el('fieldset', {}, el('legend', {}, '1 · Requérant'),
    el('div', { class: 'grid2' },
      field('nom', 'Nom de l\'appelant', { ph: 'Demander le nom' }),
      field('tel', 'Numéro (fictif)', { ro: true }),
      select('qualite', 'Qualité de l\'appelant', FICHE.qualite, null, false),
      field('lien', 'Lien avec la victime', { ph: 'ex : son fils, collègue…' }),
      select('rappel', 'Rappel possible', FICHE.rappel, null, false),
      select('langue', 'Conditions d\'échange', FICHE.langue, null, false),
      el('div', { class: 'f' }, el('label', {}, 'Heure d\'appel'), el('input', { readonly: true, value: blank ? '' : fmtTime(call.firstRingAt) })),
      el('div', { class: 'f' }, el('label', {}, 'Durée de communication'), el('input', { readonly: true, id: 't_duree', value: !blank && call.pickupAt ? fmtDuration(((call.endAt || Date.now()) - call.pickupAt) / 1000) : '—' })),
    ));
  // ----- 2. Localisation -----
  const loc = el('fieldset', {}, el('legend', {}, '2 · Localisation'),
    el('div', { class: 'grid2' },
      // adresse : à taper soi-même, ou remplie toute seule quand l'appelant la donne et quand on la valide sur la carte
      field('adresse', 'Adresse', { full: true, ph: 'Tapez-la, ou Localisation → rechercher et valider' }),
      field('commune', 'Commune'), field('cp', 'Code postal'),
      field('gps', 'Coordonnées GPS', { ro: true }),
      select('lieuType', 'Type de lieu', FICHE.lieuType, null, false),
      el('div', { class: 'f full' }, el('button', { type: 'button', class: `btn ${call.location ? '' : 'primary'} addr-btn`, onclick: () => bus.emit('goto-loc') }, call.location ? 'Modifier la localisation' : 'Rechercher et valider l\'adresse')),
    ),
    el('div', { class: 'grid3', style: 'margin-top:5px' },
      field('etage', 'Étage'), field('appartement', 'Appartement'), field('digicode', 'Digicode'),
      field('interphone', 'Interphone'), field('repere', 'Point de repère', {}), field('acces', 'Accès'),
    ));
  return [req, loc, ...qualifSections(call)];
}

// Fin de fiche : ce qui a été transmis, et le bouton pour passer à une fiche neuve
function transmission(call) {
  const advice = [...(call.advice || [])].map((a) => ADVICE_LABELS[a]).filter(Boolean);
  const informed = [...(call.informed || [])].map((s) => SERVICES[s]?.num).filter(Boolean);
  const canClose = ['ended', 'missed'].includes(call.status);
  return el('fieldset', { class: 'fiche-trans' }, el('legend', {}, '6 · Conseils et transmission'),
    el('div', { class: 'ft-row' }, el('b', {}, 'Conseils donnés : '), advice.length ? advice.join(' · ') : el('span', { class: 'muted' }, 'aucun pour l\'instant')),
    el('div', { class: 'ft-row' }, el('b', {}, 'Moyens engagés : '), call.engaged.length ? call.engaged.join(', ') : el('span', { class: 'muted' }, 'aucun')),
    el('div', { class: 'ft-row' }, el('b', {}, 'Services informés : '), informed.length ? informed.join(', ') : el('span', { class: 'muted' }, 'aucun')),
    el('div', { class: 'ft-row' }, el('b', {}, 'Fiche aux engins : '), call.ficheSent
      ? `transmise à ${fmtTime(call.ficheSent.at)} (${call.ficheSent.units.join(', ')})${call.ficheSent.n > 1 ? ` · ${call.ficheSent.n} envois` : ''}`
      : el('span', { class: 'muted' }, call.engaged.length ? 'pas encore transmise' : 'engagez d\'abord des moyens')),
    call.engaged.length ? el('div', { class: 'ft-actions' },
      el('button', { type: 'button', class: 'btn ok', title: 'Envoie par radio aux engins en route tout ce qui est noté dans la fiche (adresse, digicode, état de la victime, dangers…)', onclick: () => bus.emit('fiche:transmit', call) },
        call.ficheSent ? '📻 Renvoyer la fiche à jour aux engins' : '📻 Transmettre la fiche aux engins en route')) : null,
    el('div', { class: 'ft-actions' },
      el('button', { type: 'button', class: 'btn primary', disabled: !canClose || null, title: canClose ? '' : 'Raccrochez d\'abord la communication', onclick: () => bus.emit('fiche:done', call) }, 'Fiche terminée — nouvelle fiche'),
      el('span', { class: 'muted small' }, canClose ? 'L\'intervention continue dans l\'onglet Interventions.' : 'Disponible une fois la communication raccrochée.')));
}

function qualifSections(call) {
  const t = call.ticket;
  // ----- Qualification -----
  // domaines du type de fiche d'abord, les autres ensuite
  const own = FICHE_TYPES[t.ficheType]?.domains || [];
  const doms = [...own, ...Object.keys(QUALIF).filter((d) => !own.includes(d))];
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
  const legend3 = { police: '3 · Nature des faits', secours: '3 · Motif de l\'appel' }[t.ficheType] || '3 · Nature de l\'intervention';
  const qual = el('fieldset', {}, el('legend', {}, legend3),
    select('domaine', 'Niveau 1 — Domaine', doms, () => { t.categorie = ''; t.motif = ''; rerender(); }),
    select('categorie', 'Niveau 2 — Catégorie', cats, () => { t.motif = ''; rerender(); }),
    select('motif', 'Niveau 3 — Motif', mots, rerender),
    t.ficheType === 'police' ? el('div', { class: 'grid2', style: 'margin-top:5px' }, select('faitsEtat', 'Les faits sont…', FICHE.faitsEtat, null, false), field('heureFaits', 'Heure des faits', { ph: 'ex : il y a 5 min' })) : null,
    el('div', { style: 'margin-top:5px' }, field('circonstances', 'Circonstances (ce qui s\'est passé)', { textarea: true, full: true, ph: 'Résumé en quelques mots : chute dans l\'escalier, feu de cuisine…' })),
    el('div', { class: 'f full', style: 'margin-top:5px' }, el('label', {}, `Gravité simulée — ${GRAVITE[t.gravite]}`), grav),
    t.ficheType === 'police' ? null : el('div', { class: 'f full', style: 'margin-top:6px' }, el('label', {}, 'Raccourcis'), scGrid),
    t.risques.length ? el('div', { class: 'risk-tags' }, ...t.risques.map((r) => el('span', {}, r))) : null,
    meansTxt ? el('div', { class: 'propose' }, el('b', {}, 'Moyens suggérés : '), meansTxt, ' ',
      el('button', { type: 'button', class: 'btn sm', onclick: () => bus.emit('propose', { call, means }) }, 'Sélectionner')) : null,
    partners.length ? el('div', { class: 'propose partners' }, el('b', {}, 'Autres services concernés : '),
      ...partners.map((s) => (call.informed?.has(s)
        ? el('span', { class: 'tag ok' }, `✔ ${SERVICES[s].num} informé`)
        : el('button', { type: 'button', class: 'btn sm warn', onclick: () => bus.emit('inform', { call, svc: s }) }, `📞 Informer le ${SERVICES[s].num} (${SERVICES[s].label})`)))) : null,
  );
  const infos = (ph) => el('div', { style: 'margin-top:5px' }, field('infos', 'Informations complémentaires', { textarea: true, full: true, ph }));
  const g = (cls, ...kids) => el('div', { class: cls, style: 'margin-top:5px' }, ...kids);
  const type = t.ficheType;
  // ===== Fiche POLICE : faits, auteur(s), victimes et sécurité du requérant =====
  if (type === 'police') {
    const faits = el('fieldset', {}, el('legend', {}, '4 · Auteur(s) et fuite'),
      el('div', { class: 'grid2' }, field('auteurs', 'Nombre d\'auteurs', { ph: 'ex : 2' }), select('arme', 'Arme', FICHE.arme, null, false)),
      g('grid2', field('auteurDesc', 'Signalement (taille, tenue, signes…)', { full: true, ph: 'ex : homme 1m80, sweat noir à capuche' })),
      g('grid2', select('fuiteMoyen', 'Moyen de fuite', FICHE.fuiteMoyen, null, false), field('fuite', 'Direction de fuite', { ph: 'ex : vers la gare' })),
      g('grid2', field('vehAuteur', 'Véhicule de l\'auteur (marque, couleur, plaque)', { full: true, ph: 'ex : Clio grise, AB-123-CD' })));
    const vict = el('fieldset', {}, el('legend', {}, '5 · Victimes et sécurité'),
      el('div', { class: 'grid2' }, field('victimes', 'Nombre de victimes', { ph: 'ex : 1' }), select('blesses', 'Blessés', FICHE.blesses, null, false)),
      g('grid2', select('securite', 'Requérant en sécurité', FICHE.ouiNon, null, false), select('parler', 'Peut parler librement', FICHE.ouiNon, null, false)),
      g('grid2', field('otages', 'Personnes retenues / otages', { ph: 'ex : 3 employés' }), field('vehicules', 'Véhicules impliqués', { ph: 'ex : 1 VL' })),
      infos('Témoins, caméras, objets volés, consignes données…'));
    return [qual, faits, vict];
  }
  // ===== Fiche SECOURS MÉDICAL : bilan détaillé de la victime =====
  if (type === 'secours') {
    const bilan = el('fieldset', {}, el('legend', {}, '4 · Bilan de la victime'),
      el('div', { class: 'grid3' }, field('victimes', 'Nombre de victimes', { ph: 'ex : 1' }), select('sexe', 'Sexe', FICHE.sexe, null, false), field('age', 'Âge (approx.)', { ph: 'ex : 75 ans' })),
      g('grid3', select('conscience', 'Conscience', FICHE.conscience, null, false), select('respiration', 'Respiration', FICHE.respiration, null, false), select('circulation', 'Circulation / peau', FICHE.circulation, null, false)),
      g('grid3', select('saignement', 'Saignement', FICHE.saignement, null, false), select('intensite', 'Douleur (0 à 10)', FICHE.intensite, null, false), field('debut', 'Début des symptômes', { ph: 'ex : il y a 20 min' })),
      g('grid2', field('douleur', 'Plaintes / douleurs (où, comment)', { full: true, ph: 'ex : douleur poitrine qui serre, irradie dans le bras' })));
    const atcd = el('fieldset', {}, el('legend', {}, '5 · Antécédents et gestes en cours'),
      el('div', { class: 'grid2' }, field('antecedents', 'Antécédents', { ph: 'ex : cardiaque, diabète' }), field('traitements', 'Traitements', { ph: 'ex : anticoagulants' })),
      g('grid2', field('allergies', 'Allergies', { ph: 'ex : pénicilline' }), select('gestes', 'Gestes en cours', FICHE.gestes, null, false)),
      infos('Évolution, conseils donnés, matériel sur place (défibrillateur…)'));
    return [qual, bilan, atcd];
  }
  // ===== Fiche POMPIERS : victimes, environnement et risques =====
  const vic = el('fieldset', {}, el('legend', {}, '4 · Victime(s)'),
    el('div', { class: 'grid3' },
      field('victimes', 'Nombre de victimes', { ph: 'ex : 1' }), select('sexe', 'Sexe', FICHE.sexe, null, false), field('age', 'Âge (approx.)', { ph: 'ex : 75 ans' })),
    g('grid3', select('conscience', 'Conscience', FICHE.conscience, null, false), select('respiration', 'Respiration', FICHE.respiration, null, false), select('saignement', 'Saignement', FICHE.saignement, null, false)),
    g('grid3', field('douleur', 'Plaintes / douleurs', { ph: 'ex : douleur poitrine' }), select('intensite', 'Douleur (0 à 10)', FICHE.intensite, null, false), field('antecedents', 'Antécédents / traitements', { ph: 'ex : cardiaque, sous anticoagulants' })));
  const env = el('fieldset', {}, el('legend', {}, '5 · Environnement et risques'),
    el('div', { class: 'grid2' },
      select('danger', 'Danger sur place', FICHE.danger, null, false), field('vehicules', 'Véhicules impliqués', { ph: 'ex : 1 VL' })),
    g('grid2', select('menaces', 'Personnes menacées / bloquées', FICHE.ouiNon, null, false), select('propagation', 'Propagation (feu, fumées)', FICHE.propagation, null, false)),
    g('grid2', select('energies', 'Gaz / électricité', FICHE.energies, null, false), field('evacuation', 'Évacuation / mise en sécurité', { ph: 'ex : voisins sortis' })),
    infos('Risques particuliers, observations…'));
  return [qual, vic, env];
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
