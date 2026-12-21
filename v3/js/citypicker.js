// URGENCE 18 V3 — écran « Où se passe votre garde ? » : choix de la ville, puis construction du secteur
// (vraies casernes, police / gendarmerie, hôpitaux avec SMUR, hélistations, adresses réelles).
import { el } from './util.js';
import { searchCities, buildRegion, getRegion, keepRegion } from './region.js';
import { account, logout } from './auth.js';

const fmtPop = (n) => (n ? `${n.toLocaleString('fr-FR')} hab.` : '');

export function showCityPicker({ change = false, city = null } = {}) {
  document.querySelector('.city-picker')?.remove();
  const box = el('div', { class: 'city-box' });
  const wrap = el('div', { class: 'city-picker' }, box);
  document.body.append(wrap);
  const close = () => wrap.remove();

  const choose = () => {
    const input = el('input', { type: 'search', placeholder: 'Nom de la ville ou code postal (ex : Lyon, 33000…)', autocomplete: 'off', 'aria-label': 'Ville' });
    const list = el('div', { class: 'city-list' });
    const msg = el('p', { class: 'muted small' });
    let timer = null, seq = 0;
    const run = async () => {
      const q = input.value.trim(), my = ++seq;
      if (q.length < 2) { list.replaceChildren(); msg.textContent = ''; return; }
      msg.textContent = 'Recherche…';
      try {
        const res = await searchCities(q);
        if (my !== seq) return;
        msg.textContent = res.length ? '' : 'Aucune ville trouvée. Vérifiez l\'orthographe ou tapez le code postal.';
        list.replaceChildren(...res.map((c) => el('button', { class: 'city-item', onclick: () => build(c) },
          el('b', {}, c.nom), el('span', { class: 'muted small' }, ` ${c.cp || c.dep} · ${fmtPop(c.pop)}`))));
      } catch { if (my === seq) msg.textContent = 'Pas de connexion : il faut Internet pour préparer une ville (une seule fois).'; }
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
    box.replaceChildren(...[
      change ? el('button', { class: 'btn ghost close', onclick: close }, '✕') : null,
      el('h2', {}, '📍 Où se passe votre garde ?'),
      !change && account ? el('p', {}, 'Bienvenue ', el('b', {}, account.name), ' ! Votre ville sera enregistrée dans votre compte : vous n\'aurez à la choisir qu\'une fois. ', el('button', { class: 'btn ghost sm', onclick: logout }, 'Changer de compte')) : null,
      el('p', {}, 'Choisissez votre ville. Le jeu utilise les ', el('b', {}, 'vraies casernes de pompiers, commissariats, brigades de gendarmerie, hôpitaux avec urgences (d\'où part le SMUR) et hélistations'), ' autour d\'elle, et des adresses réelles pour les appels.'),
      el('p', { class: 'muted small' }, 'Les appels, les victimes, les engins et les équipages restent fictifs : c\'est une simulation pédagogique.'),
      input, msg, list,
      change && getRegion() ? el('p', { class: 'muted small' }, `Ville actuelle : ${getRegion().city.nom}. Les engins achetés vous suivent dans la nouvelle ville.`) : null,
      el('p', { class: 'muted tiny' }, 'Données : © les contributeurs OpenStreetMap, Base Adresse Nationale et geo.api.gouv.fr (licences libres).')].filter(Boolean));
    setTimeout(() => input.focus(), 50);
  };

  const build = async (city) => {
    const steps = el('ul', { class: 'city-steps' });
    box.replaceChildren(el('h2', {}, `📍 Préparation du secteur de ${city.nom}`),
      el('p', { class: 'muted small' }, 'Une minute environ : le jeu va chercher les bases réelles et des adresses autour de la ville. Gardez l\'écran ouvert.'), steps);
    const step = (t) => steps.append(el('li', {}, t));
    try {
      const r = await buildRegion(city, step);
      await keepRegion(account, r); // la ville suit le compte sur tous les appareils
      summary(r);
    } catch (e) {
      step(`❌ ${e.message || 'Erreur pendant la préparation.'}`);
      box.append(el('div', { class: 'city-actions' }, el('button', { class: 'btn primary', onclick: () => build(city) }, 'Réessayer'), el('button', { class: 'btn', onclick: choose }, 'Choisir une autre ville')));
    }
  };

  const summary = (r) => {
    const by = (svc) => r.stations.filter((s) => s.service === svc && s.id !== 'RAI');
    const lst = (arr) => el('ul', { class: 'city-sum' }, ...arr.map((s) => el('li', {}, s.nom, el('span', { class: 'muted small' }, ` — ${s.vehicles.join(', ')}`))));
    box.replaceChildren(
      el('h2', {}, `✅ Secteur de ${r.city.nom} prêt`),
      el('p', {}, `${r.counts.fire} casernes · ${r.counts.police} commissariats / brigades · ${r.counts.hosp} hôpitaux · ${r.counts.adresses} adresses réelles`),
      el('details', { open: true }, el('summary', {}, '🚒 Sapeurs-pompiers'), lst(by('pompiers'))),
      el('details', {}, el('summary', {}, '🚓 Police et gendarmerie'), lst(by('police'))),
      el('details', {}, el('summary', {}, '🚑 SAMU, SMUR et hélicoptère'), lst(by('samu')), el('p', { class: 'small' }, '🏥 Hôpitaux pour les transports : ', r.hospitals.map((h) => h.nom).join(' · '))),
      el('div', { class: 'city-actions' },
        el('button', { class: 'btn primary', onclick: () => location.reload() }, `▶ Commencer ma garde à ${r.city.nom}`),
        el('button', { class: 'btn', onclick: choose }, 'Choisir une autre ville')));
  };

  if (city) build(city); else choose(); // ville déjà connue du compte : on prépare directement son secteur
}
