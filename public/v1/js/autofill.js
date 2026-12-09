// Remplissage automatique de la fiche (réglable dans ⚙ Paramètres).
// Quand l'appelant donne une information que vous lui avez demandée (nom, étage, digicode, nombre de victimes…),
// elle est recopiée dans la bonne case de la fiche. Rien n'est inventé : seulement ce qu'il a réellement dit.
// Une case que vous avez déjà remplie vous-même n'est jamais écrasée.
// L'adresse, elle, reste à rechercher et valider sur la carte (c'est le cœur du métier).
import { bus } from './util.js';
import { FACT_LABELS } from './dialogue.js';

export const autoFillState = { enabled: true };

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
    case 'where': case 'commune': case 'cp': case 'number': case 'street': case 'road': case 'callback': case 'what':
      break; // localisation : à valider sur la carte ; numéro : déjà affiché
    case 'gps': if (call.flags.gpsGiven) out._info = `Coordonnées GPS données par l'appelant : ${call.loc.lat.toFixed(5)}, ${call.loc.lon.toFixed(5)}`; break;
    default: if (answer) out._info = `${FACT_LABELS[key] || key} : ${clean(answer)}`;
  }
  return out;
}

export function applyFacts(call, key) {
  if (!autoFillState.enabled || !call?.ticket) return [];
  const t = call.ticket;
  t._auto ||= {};
  const f = fieldsFor(call, key, call.lastAnswer?.[key]);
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
    for (const k of changed) {
      const inp = document.getElementById(`t_${k}`);
      if (inp && inp !== document.activeElement) { inp.value = t[k]; inp.classList.remove('autofilled'); void inp.offsetWidth; inp.classList.add('autofilled'); }
    }
    bus.emit('ticket:change', call);
  }
  return changed;
}

// petit délai : la case se remplit au moment où l'appelant répond, pas avant
bus.on('call:fact', ({ call, key }) => setTimeout(() => applyFacts(call, key), 900));
