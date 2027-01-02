// Remplissage automatique de la fiche (réglable dans ⚙ Paramètres).
// Quand l'appelant donne une information que vous lui avez demandée (nom, étage, digicode, nombre de victimes…),
// elle est recopiée dans la bonne case de la fiche. Rien n'est inventé : seulement ce qu'il a réellement dit.
// Une case que vous avez déjà remplie vous-même n'est jamais écrasée.
// L'adresse est recopiée telle que l'appelant l'a dite, mais reste à rechercher et valider sur la carte (c'est le cœur du métier).
// Trois réglages : 'tout' (tout est noté), 'adresse' (seulement l'adresse : vous notez le reste vous-même,
// et l'appelant patiente plus longtemps), 'rien'.
import { bus, norm } from './util.js';
import { FACT_LABELS } from './dialogue.js';
import { extractAddress } from './location.js';

export const autoFillState = { enabled: true, mode: 'tout' };
export const FILL_MODES = {
  tout: 'Tout noter automatiquement',
  adresse: 'Adresse seulement (vous notez le reste, l\'appelant patiente plus longtemps)',
  rien: 'Rien (tout à la main)',
};
const ADDRESS_KEYS = new Set(['where', 'commune', 'cp', 'number', 'street', 'road', 'signs']);

// Adresse dite par l'appelant -> cases Adresse / Commune / Code postal (sans valider la position)
export function addressFields(call) {
  const said = call.transcript.filter((l) => l.who === 'caller').map((l) => l.text);
  const a = extractAddress(said);
  const out = {};
  if (a.voie) out.adresse = `${a.numero ? `${a.numero} ` : ''}${a.voie}`;
  if (a.commune) out.commune = a.commune;
  if (a.cp) out.cp = a.cp;
  return out;
}

const NUM = { un: 1, une: 1, seul: 1, seule: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };

// « Il y a deux personnes dedans » -> 2 ; « personne n'est blessé » -> 0 ; « beaucoup » -> 5+
export function countFrom(text) {
  const t = String(text || '').toLowerCase();
  if (/personne n'est (bless|touch)|aucun (bless|mort)|pas de bless/.test(t)) return '0';
  if (/beaucoup|plein|énormément|je sais pas combien/.test(t)) return '5+';
  const nums = [];
  for (const m of t.matchAll(/\b(\d+|une?|seule?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\b/g)) nums.push(/\d/.test(m[1]) ? +m[1] : NUM[m[1]]);
  if (!nums.length) return /juste|seul/.test(t) ? '1' : '';
  const n = Math.max(...nums);
  return /au moins|plus de/.test(t) && n >= 5 ? `${n}+` : String(n);
}

// Réponse de l'appelant -> case à choix de la fiche (rien si ce n'est pas clair)
export function conscienceOf(a) {
  const t = String(a || '').toLowerCase();
  if (/ne (me )?r[ée]pond (pas|plus)|inconscien|ne r[ée]agit (pas|plus)|sans connaissance|perdu connaissance|ne bouge plus|yeux ferm/.test(t)) return 'Inconsciente';
  if (/confus|bizarre|somnol|endormi|vaseu|un peu|dans les vapes|incoh/.test(t)) return 'Obnubilée / confuse';
  if (/r[ée]pond|conscien|me parle|il parle|elle parle|yeux ouverts|r[ée]agit|oui/.test(t)) return 'Consciente';
  return '';
}
export function respirationOf(a) {
  const t = String(a || '').toLowerCase();
  if (/ne respire (pas|plus)|respire plus|aucune respiration|ne bouge pas.*(ventre|poitrine)|r[âa]le/.test(t)) return 'Absente / anormale';
  if (/du mal|difficile|siffle|essouffl|vite|halète|hal[eè]te|bruyant|s'[ée]touffe|cherche (son|l')air/.test(t)) return 'Difficile';
  if (/respire|oui|normal/.test(t)) return 'Normale';
  return '';
}
export function saignementOf(a) {
  const t = String(a || '').toLowerCase();
  if (/ne saigne pas|pas de sang|aucun saignement|non[ ,.]/.test(t)) return 'Aucun';
  if (/beaucoup|abondant|[ée]norm[ée]ment|partout|flaque|gicle|pisse|arr[eê]te pas/.test(t)) return 'Abondant';
  if (/un peu|l[ée]g|petite|[ée]gratign|quelques gouttes/.test(t)) return 'Léger';
  return '';
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^(euh|ben|bah|alors)[,…. ]+/i, '').trim();

// Ce qu'on peut déduire d'une réponse : { champ: valeur }
export function fieldsFor(call, key, answer) {
  const d = call.locDetails || {};
  const out = {};
  switch (key) {
    case 'name': out.nom = `${call.caller.prenom} ${call.caller.nom}`; break;
    case 'floor':
      if (d.kind === 'logement') { out.etage = d.floor === 0 ? 'RDC' : String(d.floor); out.appartement = `${d.apt}${d.bat ? ` (bât. ${d.bat})` : ''}`; }
      else if (d.kind === 'maison' || d.kind === 'erp') out.etage = 'RDC';
      break;
    case 'access':
      if (d.kind === 'logement') { if (d.code) out.digicode = String(d.code); if (d.interphone) out.interphone = d.interphone; }
      else out.acces = clean(answer);
      break;
    case 'signs': out.repere = clean(answer).replace(/^(on est |il y a )/i, '').replace(/\.$/, ''); break;
    case 'count': { const n = countFrom(answer); if (n) out.victimes = n; break; }
    case 'vehicles': out.vehicules = clean(answer).replace(/\.$/, ''); break;
    case 'where': case 'commune': case 'cp': case 'number': case 'street': case 'road': case 'callback':
      break; // localisation : à valider sur la carte ; numéro : déjà affiché
    case 'what': out.circonstances = clean(answer).replace(/\.$/, ''); break;
    case 'gps': if (call.flags.gpsGiven) out._info = `Coordonnées GPS données par l'appelant : ${call.loc.lat.toFixed(5)}, ${call.loc.lon.toFixed(5)}`; break;
    // fiche détaillée : la case correspondante, sinon les informations complémentaires
    case 'age': { const m = String(answer).match(/(\d{1,3})\s*(ans|mois)/i); if (m) out.age = `${m[1]} ${m[2].toLowerCase()}`; else out._info = `Âge : ${clean(answer)}`; break; }
    case 'gender': if (/femme/i.test(answer)) out.sexe = 'Femme'; else if (/homme/i.test(answer)) out.sexe = 'Homme'; break;
    case 'conscious': { const v = conscienceOf(answer); if (v) out.conscience = v; out._info = `Conscience : ${clean(answer)}`; break; }
    case 'breathing': { const v = respirationOf(answer); if (v) out.respiration = v; out._info = `Respiration : ${clean(answer)}`; break; }
    case 'bleeding': { const v = saignementOf(answer); if (v) out.saignement = v; out._info = `Saignement : ${clean(answer)}`; break; }
    case 'painscale': { const m = String(answer).match(/\b(10|\d)\b/); if (m) out.intensite = m[1]; out._info = `Douleur : ${m ? m[1] + '/10' : clean(answer)}`; break; }
    case 'pain': case 'symptoms': out.douleur = clean(answer).replace(/\.$/, ''); break;
    case 'history': out.antecedents = clean(answer).replace(/\.$/, ''); break;
    case 'treatment': if (call.ticket.ficheType === 'secours') out.traitements = clean(answer).replace(/\.$/, ''); else out.antecedents = clean(answer).replace(/\.$/, ''); break;
    case 'since': if (call.ticket.ficheType === 'police') out.heureFaits = clean(answer).replace(/\.$/, ''); else out.debut = clean(answer).replace(/\.$/, ''); break;
    // fiche police
    case 'suspect': out.auteurDesc = clean(answer).replace(/\.$/, ''); break;
    case 'weapon': case 'shots': { const a = norm(answer || '');
      const v = /pistolet|fusil|revolver|arme a feu|kalach|tir|coups? de feu|balle/.test(a) && !/\bnon\b|pas (de |d')?(arme|tir|coup)/.test(a) ? 'Arme à feu'
        : /couteau|cutter|lame|machette/.test(a) ? 'Arme blanche (couteau…)' : /batte|barre|baton/.test(a) ? 'Objet contondant'
          : /\bnon\b|pas d'arme|aucune|rien vu/.test(a) ? (key === 'weapon' ? 'Aucune' : '') : '';
      if (v) out.arme = v; out._info = `${key === 'shots' ? 'Coups de feu' : 'Arme'} : ${clean(answer)}`; break; }
    case 'fled': { const a = norm(answer || ''); if (/pas parti|toujours (la|ici|dedans)|encore (la|ici|dedans)/.test(a)) { out.fuiteMoyen = 'Toujours sur place'; out.faitsEtat = 'En cours'; break; } }
      out.fuite = clean(answer).replace(/\.$/, ''); { const a = norm(answer || ''); out.fuiteMoyen = /voiture|vehicule|camionnette/.test(a) ? 'Voiture' : /scooter|moto|velo/.test(a) ? 'Deux-roues' : /pied|courant|couru/.test(a) ? 'À pied' : ''; } break;
    case 'still_there': { const a = norm(answer || ''); if (/\boui\b|toujours|encore la|il est la/.test(a)) { out.faitsEtat = 'En cours'; out.fuiteMoyen = 'Toujours sur place'; } else if (/\bnon\b|parti/.test(a)) out.faitsEtat = 'Vient de se produire'; out._info = `Auteur sur place : ${clean(answer)}`; break; }
    case 'hostages': out.otages = clean(answer).replace(/\.$/, ''); break;
    case 'safe': { const a = norm(answer || ''); out.securite = /\boui\b|en securite|a l'abri|cache/.test(a) ? 'Oui' : /\bnon\b/.test(a) ? 'Non' : ''; break; }
    case 'can_talk': { const a = norm(answer || ''); out.parler = /\boui\b|je peux/.test(a) ? 'Oui' : /\bnon\b|chuchot|pas fort/.test(a) ? 'Non' : ''; break; }
    case 'who': case 'vname': out.lien = clean(answer).replace(/^c'est /i, '').replace(/\.$/, ''); break;
    default: if (answer) out._info = `${FACT_LABELS[key] || key} : ${clean(answer)}`;
  }
  return out;
}

export function applyFacts(call, key) {
  const mode = autoFillState.enabled ? autoFillState.mode || 'tout' : 'rien';
  if (mode === 'rien' || !call?.ticket) return [];
  if (mode === 'adresse' && !ADDRESS_KEYS.has(key)) return [];
  // appel rattaché à une affaire : on complète la fiche de l'affaire (c'est elle qui est affichée)
  const shown = call.linkedCall || call;
  const t = shown.ticket;
  t._auto ||= {};
  if (shown.location || call.location) { if (mode === 'adresse') return []; } // position déjà validée : l'adresse est déjà dans la fiche
  const f = ADDRESS_KEYS.has(key) ? (shown.location || call.location ? {} : addressFields(call)) : {};
  if (mode === 'tout') Object.assign(f, fieldsFor(call, key, call.lastAnswer?.[key]));
  const changed = [];
  for (const [k, v] of Object.entries(f)) {
    if (!v) continue;
    if (k === '_info') {
      if (t._auto[`info:${key}`]) continue;
      t.infos = (t.infos ? t.infos + '\n' : '') + v;
      t._auto[`info:${key}`] = true;
      changed.push('infos');
    } else if (!t[k] || t._auto[k] === t[k]) { // jamais par-dessus une saisie de l'opérateur
      if (t[k] === v) continue;
      t[k] = v; t._auto[k] = v; changed.push(k);
    }
  }
  if (changed.length) {
    // mise à jour des cases affichées sans redessiner la fiche (on ne gêne pas une saisie en cours)
    const visible = document.getElementById('ticketNum')?.textContent === `N° ${shown.num}`; // jamais dans la fiche d'un autre appel
    for (const k of visible ? changed : []) {
      const inp = document.getElementById(`t_${k}`);
      if (inp && inp !== document.activeElement) { inp.value = t[k]; inp.classList.remove('autofilled'); void inp.offsetWidth; inp.classList.add('autofilled'); }
    }
    bus.emit('ticket:change', shown);
  }
  return changed;
}

// Nature de l'appel (domaine › catégorie › motif) : proposée toute seule dès que l'appelant a expliqué ce qui se passe.
// Le type de fiche (pompiers, police, secours médical) suit. Jamais par-dessus un choix de l'opérateur, et modifiable.
export function applyNature(call) {
  const mode = autoFillState.enabled ? autoFillState.mode || 'tout' : 'rien';
  const shown = call?.linkedCall || call, t = shown?.ticket, tpl = shown?.tpl;
  if (mode !== 'tout' || !t || t.domaine || t.motif || !tpl?.domaine || !tpl.motif) return false;
  t._auto ||= {};
  t.domaine = tpl.domaine; t.categorie = tpl.categorie || ''; t.motif = tpl.motif;
  Object.assign(t._auto, { domaine: t.domaine, categorie: t.categorie, motif: t.motif, nature: true });
  bus.emit('ticket:nature', shown); bus.emit('ticket:change', shown);
  return true;
}
bus.on('call:line', ({ call, m }) => { if (m?.who === 'caller' && call?.status === 'active') setTimeout(() => applyNature(call), 2500); });

// petit délai : la case se remplit au moment où l'appelant répond, pas avant
bus.on('call:fact', ({ call, key }) => setTimeout(() => applyFacts(call, key), 900));
