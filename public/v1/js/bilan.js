// Bilan d'appel : rédigé automatiquement quand la communication se termine, enregistré avec l'affaire,
// et transmissible aux engins engagés (radio) et aux services partenaires (15, 17, 18).
import { bus, fmtTime, fmtDuration } from './util.js';
import { FACT_LABELS, ADVICE_LABELS } from './dialogue.js';
import { SERVICES, POSTES, posteServices } from './data/stations.js';
import { GRAVITE } from './data/qualif.js';

const TICKET_KEYS = { name: 'nom', floor: 'etage', access: 'digicode', count: 'victimes', vehicles: 'vehicules', signs: 'repere' };
const shortTxt = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Tout ce que l'appelant a répondu, sous forme [libellé, valeur]
export function infoItems(c, n = 90) {
  const t = c.ticket, items = [];
  const push = (k, v) => { if (v) items.push([k, shortTxt(v, n)]); };
  push('Adresse', c.location ? c.location.label : '');
  push('Nom', t.nom);
  if (t.etage || t.appartement) push('Étage / appt', [t.etage && (t.etage === 'RDC' ? 'RDC' : `${t.etage}e étage`), t.appartement && `appt ${t.appartement}`].filter(Boolean).join(', '));
  if (t.digicode || t.interphone) push('Accès', [t.digicode && `code ${t.digicode}`, t.interphone && `interphone ${t.interphone}`].filter(Boolean).join(', '));
  push('Victimes', t.victimes);
  push('Motif', t.motif);
  for (const k of c.revealed) {
    if (['where', 'commune', 'cp', 'number', 'street', 'callback'].includes(k)) continue;
    if (TICKET_KEYS[k] && t[TICKET_KEYS[k]]) continue;
    if (k === 'floor' && (t.etage || t.appartement)) continue;
    push(FACT_LABELS[k] || k, c.lastAnswer?.[k]);
  }
  if (c.geoloc?.acc) push('Géolocalisation', `±${c.geoloc.acc} m (${c.geoloc.source})`);
  return items;
}

export function buildBilan(c) {
  const t = c.ticket;
  const L = [];
  L.push(`BILAN D'APPEL — affaire ${c.num} — ${fmtTime(c.firstRingAt)}`);
  L.push(`Poste : ${POSTES[c.poste]?.label || c.poste} · durée de communication ${c.pickupAt ? fmtDuration(((c.endAt || Date.now()) - c.pickupAt) / 1000) : '—'}`);
  L.push(`Appelant : ${t.nom || 'nom non recueilli'} · ${c.caller.phone}`);
  L.push(`Lieu : ${c.location ? c.location.label : 'NON VALIDÉ'}${t.etage ? ` · étage ${t.etage}` : ''}${t.appartement ? ` · appt ${t.appartement}` : ''}${t.digicode ? ` · code ${t.digicode}` : ''}`);
  L.push(`Motif : ${t.motif ? `${t.domaine} › ${t.categorie} › ${t.motif}` : 'non qualifié'}${t.gravite ? ` · gravité : ${GRAVITE[t.gravite]}` : ''}`);
  if (t.victimes) L.push(`Victimes : ${t.victimes}`);
  const infos = infoItems(c, 160).filter(([k]) => !['Adresse', 'Nom', 'Motif', 'Victimes', 'Étage / appt', 'Accès'].includes(k));
  if (infos.length) { L.push('Renseignements :'); for (const [k, v] of infos) L.push(`  - ${k} : ${v}`); }
  if (t.risques?.length) L.push(`Risques : ${t.risques.join(', ')}`);
  const adv = [...c.advice].map((a) => ADVICE_LABELS[a] || a);
  if (adv.length) L.push(`Conseils donnés : ${adv.join(', ')}`);
  L.push(`Moyens engagés : ${c.engaged.length ? c.engaged.join(', ') : 'aucun'}`);
  if (c.informed?.size) L.push(`Services informés : ${[...c.informed].map((s) => SERVICES[s].num).join(', ')}`);
  // observations saisies (sans répéter ce qui figure déjà dans les renseignements)
  const known = infos.map(([k]) => `${k} :`).concat(c.geoloc ? ['Géolocalisation du téléphone'] : []);
  const extra = String(t.infos || '').split('\n').map((x) => x.trim()).filter((x) => x && !known.some((k) => x.startsWith(k)));
  if (extra.length) L.push(`Observations : ${extra.join(' / ')}`);
  return L.join('\n');
}

// À qui peut-on transmettre ? Les engins engagés, et les services partenaires concernés
export function bilanTargets(c, partners = []) {
  const own = posteServices(c.poste);
  const out = [];
  if (c.engaged.length) out.push({ id: 'engins', label: `📻 Aux engins engagés (${c.engaged.length})` });
  const svcs = new Set([...(c.informed || []), ...partners].filter((s) => !own.includes(s)));
  // le SAMU est toujours destinataire d'un bilan de victime au CTA ; les pompiers au 15 s'ils sont engagés
  for (const s of svcs) out.push({ id: s, label: `${SERVICES[s].icon} Au ${SERVICES[s].num} (${SERVICES[s].label})` });
  if (c.poste !== '15' && own.includes('samu') && c.ticket.victimes && c.ticket.victimes !== '0' && !svcs.has('samu')) out.push({ id: 'samu', label: '🚑 Au médecin régulateur du 15' });
  return out;
}

export function makeBilan(c) {
  if (!c.pickupAt) return null;
  c.bilan = { text: buildBilan(c), at: Date.now(), sentTo: c.bilan?.sentTo || [] };
  bus.emit('call:bilan', c);
  return c.bilan;
}

export function transmitBilan(c, target, radio) {
  if (!c.bilan) makeBilan(c);
  else c.bilan.text = buildBilan(c); // à jour au moment de l'envoi
  if (c.bilan.sentTo.includes(target)) return false;
  c.bilan.sentTo.push(target);
  if (target === 'engins') {
    setTimeout(() => radio(c.engaged[0], `Bien reçu le bilan de l'appel pour l'affaire ${c.num}.`, c, 'info'), 1500);
    return true;
  }
  const S = SERVICES[target] || { num: target, label: target };
  setTimeout(() => radio(`Centre ${S.num}`, `Bilan de l'affaire ${c.num} bien reçu, merci.`, c, 'info'), 2000);
  return true;
}
