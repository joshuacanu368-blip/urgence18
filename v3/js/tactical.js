// Trafic tactique sur les canaux d'intervention (5 à 8) : une fois sur place, les équipes racontent à la radio
// tout ce qui se passe, comme en vrai (« suspect en fuite direction…, à pied, sweat noir », « un interpellé »,
// « feu maîtrisé », « bouton d'alerte activé, besoin de renfort immédiat »…).
// - un script de 4 à 10 messages, dans l'ordre, adapté au type de mission (attentat, prise d'otage, rixe, feu…) ;
// - posté par le chemin radio habituel (journal radio + voix radio quand on écoute ce canal) ;
// - au moins 20 s entre deux messages d'une même affaire, rien pendant la pause, arrêt à la fin de l'intervention ;
// - le bouton d'alerte (rare, missions violentes) est une vraie demande de renfort à accorder ou refuser.
import { bus, sim } from './util.js';
import { G } from './game.js';
import * as fleet from './fleet.js';
import { serviceOf } from './data/stations.js';

export const MIN_GAP = 20000; // ms réelles entre deux messages tactiques d'une même affaire
const ON_SCENE = ['lieux', 'intervention'];
const realMs = (simSec) => (simSec * 1000) / (sim.speed || 1);

// ---------------------------------------------------------------------------------------------
// Type de mission
// ---------------------------------------------------------------------------------------------
const BY_ID = {
  'attaque-salle': 'attentat', 'attaque-terrasse': 'attentat', 'attaque-rue': 'attentat',
  'prise-otage': 'otage', 'prise-otage-passant': 'otage', 'prise-otage-voisin': 'otage',
  braquage: 'braquage', rixe: 'rixe', 'individu-couteau': 'arme', 'agression-rue': 'arme',
  'cambriolage-en-cours': 'cambriolage',
  'vol-voiture-en-cours': 'poursuite', 'rodeo-urbain': 'poursuite', 'conducteur-dangereux': 'poursuite', 'delit-fuite': 'poursuite', 'vol-arrache': 'poursuite',
  'violences-intrafamiliales': 'violences', differend: 'violences', 'tapage-voisins': 'violences',
  'colis-suspect': 'colis', disparition: 'recherche', 'disparition-enfant': 'recherche',
  'feu-vegetation': 'vegetation', 'feu-talus': 'vegetation', 'special-feu-foret': 'vegetation', 'special-feu-foret-maison': 'vegetation', 'special-feu-foret-camping': 'vegetation',
  'feu-vehicule': 'feu-petit', 'feu-poubelle': 'feu-petit', 'feu-gros-vehicule': 'feu-petit', 'special-carambolage-feu': 'feu-petit',
};
const BY_MOTIF = [
  [/attaque arm|tuerie|attentat/i, 'attentat'], [/otage|séquestr/i, 'otage'], [/main armée|braquage/i, 'braquage'], [/rixe/i, 'rixe'],
  [/armé|couteau|menaçant|agression/i, 'arme'], [/cambriol/i, 'cambriolage'], [/vol de véhicule|rodéo|conduite dangereuse|délit de fuite|arraché/i, 'poursuite'],
  [/violence|différend|tapage/i, 'violences'], [/colis suspect/i, 'colis'], [/disparition/i, 'recherche'],
  [/végétation|broussaille|forêt/i, 'vegetation'], [/feu de véhicule|feu de poubelle/i, 'feu-petit'], [/feu|fumée/i, 'feu'], [/accident de circulation/i, 'avp'],
];
export function scriptKind(tpl = {}) {
  if (BY_ID[tpl.id]) return BY_ID[tpl.id];
  const motif = `${tpl.motif || ''} ${tpl.titre || ''}`;
  for (const [re, k] of BY_MOTIF) if (re.test(motif)) return k;
  if (tpl.domaine === 'Police / gendarmerie') return 'police';
  if (tpl.domaine === 'Incendie') return 'feu';
  if (['Secours à personne', 'Aide médicale urgente'].includes(tpl.domaine)) return 'secours';
  return 'divers';
}
const POLICE = ['attentat', 'otage', 'braquage', 'rixe', 'arme', 'cambriolage', 'poursuite', 'violences', 'colis', 'recherche', 'police'];
export const serviceOfKind = (k) => (POLICE.includes(k) ? 'police' : k === 'secours' ? 'secours' : 'pompiers');
// qui parle : le chef sur place d'abord
const LEAD = {
  police: ['RAID', 'PSIG', 'BAC', 'PS', 'GEND'],
  pompiers: ['VL', 'FPT', 'FPTL', 'CCF', 'EPA', 'VSR', 'VTU', 'VPL', 'VSAV'],
  secours: ['SMUR', 'VSAV', 'VL', 'FPT', 'FPTL', 'VSR', 'HELI', 'AMBU'],
};
// probabilité du bouton d'alerte (ou du « message urgent » d'un sapeur en difficulté)
export const PANIC_P = { attentat: 0.5, otage: 0.25, braquage: 0.3, rixe: 0.35, arme: 0.3, cambriolage: 0.15, poursuite: 0.15, violences: 0.15, police: 0.05, feu: 0.1, vegetation: 0.08 };

// ---------------------------------------------------------------------------------------------
// Scripts : { t: texte ou variantes, p: probabilité (1 par défaut), panic / follow }
// Variables : {aulieu} {lavoie} {delavoie} {commune} {vers} {signal} {u2} {n} {ha}
// ---------------------------------------------------------------------------------------------
const PANIC_POLICE = { panic: { 'BAC|PS': 1 }, t: [
  'Bouton d\'alerte activé ! Agents pris à partie {aulieu}, besoin de renfort immédiat !',
  'Bouton d\'alerte ! Collègue au sol, on est pris à partie {aulieu}, envoyez du renfort immédiatement !',
  'Urgent, urgent ! Bouton d\'alerte activé, agent en difficulté {aulieu}, besoin de renfort immédiat !',
] };
const PANIC_FEU = { panic: { VSAV: 1 }, t: [
  'Message urgent ! Un sapeur blessé lors de l\'attaque du feu, il est ressorti par le binôme, demandons un VSAV immédiatement {aulieu} !',
  'Message urgent ! Chute d\'un équipier dans l\'escalier, il est conscient, demandons un VSAV en urgence {aulieu} !',
] };
const FOLLOW = { follow: true };

const SCRIPTS = {
  attentat: [
    { t: ['Engagés au contact, tirs entendus {aulieu} ! Tous les effectifs, prudence, on progresse à couvert.', 'Sur place, détonations en cours {aulieu} ! On se met à couvert, on avance par bonds.'] },
    { t: ['Plusieurs victimes au sol devant l\'établissement. On sécurise avant de faire avancer les secours.', 'On a des blessés sur le trottoir, personne n\'avance tant que la zone n\'est pas sûre.'] },
    PANIC_POLICE,
    { t: ['Un assaillant neutralisé. Un deuxième individu en fuite {vers}, à pied, {signal}.', 'Un tireur au sol, neutralisé. Un complice part en courant {vers}, {signal} !'] },
    { t: ['Périmètre bouclé, on tient les accès {delavoie}. Plus aucun civil ne passe.', 'Bouclage en place sur {lavoie}, {u2} tient le carrefour.'] },
    FOLLOW,
    { t: ['Suspect appréhendé ! Deuxième individu interpellé dans une cour, un interpellé, on le ramène sous escorte.', 'Individu en fuite intercepté par {u2}, il est au sol, menotté. Un interpellé.'] },
    { t: 'Point de regroupement des victimes installé à l\'angle de la rue, on fait avancer les secours sous protection.', p: 0.8 },
    { t: 'Fouille des locaux en cours, pièce par pièce. Pas d\'autre menace pour l\'instant.', p: 0.7 },
    { t: ['Point de situation : menace neutralisée, un interpellé, victimes prises en charge par les secours. Périmètre maintenu pour les constatations.', 'Point de situation : zone sécurisée, un individu neutralisé, un interpellé. On passe la main à la police judiciaire.'] },
  ],
  otage: [
    { t: ['Sur place {aulieu}. Individu retranché avec au moins un otage, on établit le périmètre.', 'Arrivés {aulieu}, individu barricadé à l\'intérieur avec des otages. Périmètre en cours.'] },
    { t: 'On fait évacuer les immeubles voisins, {u2} bloque la circulation sur {lavoie}.', p: 0.8 },
    { t: ['Contact téléphonique établi avec le preneur d\'otage, négociation en cours.', 'Le négociateur est en ligne avec l\'individu, il est très agité mais il parle.'] },
    PANIC_POLICE,
    { t: 'Il demande un véhicule et de l\'argent, on fait durer. Il dit être armé d\'un couteau.', p: 0.7 },
    FOLLOW,
    { t: ['Un otage libéré ! Il sort par l\'entrée principale, pris en charge, il est choqué mais indemne.', 'Première libération : une femme sort les mains en l\'air, on la récupère.'] },
    { t: ['L\'individu se rend, il sort les mains sur la tête. Individu maîtrisé, un interpellé !', 'Assaut donné ! Individu maîtrisé au sol, un interpellé, aucun blessé parmi les otages.'] },
    { t: 'Point de situation : tous les otages sont sains et saufs, l\'auteur est conduit au commissariat. Levée progressive du périmètre.' },
  ],
  braquage: [
    { t: ['Sur place {aulieu}. Les auteurs ont pris la fuite avant notre arrivée.', 'Arrivés {aulieu}, le commerce est sécurisé, les auteurs sont partis.'] },
    { t: ['Deux individus cagoulés, partis en deux-roues {vers}. Signalement : {signal}.', 'Auteur parti à pied {vers}, {signal}, il aurait une arme de poing.'] },
    { t: 'Diffusion du signalement à toutes les patrouilles du secteur.', p: 0.8 },
    PANIC_POLICE,
    { t: ['Deux-roues retrouvé abandonné deux rues plus loin, moteur encore chaud.', '{u2} en visuel sur un individu correspondant au signalement, on le suit.'], p: 0.8 },
    FOLLOW,
    { t: ['Suspect appréhendé ! Un interpellé, arme et butin retrouvés sur lui.', 'Individu interpellé dans un hall d\'immeuble, un interpellé, on le ramène.'] },
    { t: 'Les victimes sont choquées mais indemnes. Prise de plainte et relevés en cours, la police technique est demandée.' },
  ],
  rixe: [
    { t: ['Sur place, une quinzaine d\'individus en train de se battre {aulieu} !', 'Arrivés {aulieu}, rixe en cours, une dizaine de personnes, certains avec des barres.'] },
    { t: 'On se met en ligne, on sépare les groupes. Usage de gaz lacrymogène pour disperser.' },
    PANIC_POLICE,
    { t: ['Plusieurs individus en fuite {vers}, à pied, l\'un d\'eux {signal}.', 'Un groupe part en courant {vers}, {u2} les suit.'] },
    FOLLOW,
    { t: ['Deux individus interpellés, on les ramène au poste.', 'Suspect appréhendé par {u2}, un interpellé. Le reste du groupe s\'est dispersé.'] },
    { t: ['Un blessé léger à l\'arcade, pris en charge sur place.', 'Une victime avec une plaie au cuir chevelu, consciente, prise en charge.'], p: 0.8 },
    { t: 'Point de situation : calme revenu, deux interpellés, un blessé léger. On reste en surveillance sur le secteur.' },
  ],
  arme: [
    { t: ['Individu repéré {aulieu}, couteau à la main. On garde la distance.', 'En visuel sur l\'individu {aulieu}, il est armé d\'un couteau, il crie.'] },
    { t: 'On fait reculer les passants, {u2} bloque la rue de l\'autre côté.', p: 0.8 },
    { t: 'Il refuse d\'obtempérer, il avance vers nous. Sommations faites !' },
    PANIC_POLICE,
    FOLLOW,
    { t: ['Individu désarmé et maîtrisé au sol, menotté. Un interpellé !', 'Usage du pistolet à impulsion électrique, individu maîtrisé, un interpellé.'] },
    { t: ['Aucun blessé parmi les effectifs. La victime a une plaie superficielle au bras, prise en charge.', 'Pas de blessé de notre côté, la victime est choquée, prise en charge par les secours.'], p: 0.8 },
    { t: 'Point de situation : auteur interpellé, arme saisie, on le conduit au commissariat.' },
  ],
  cambriolage: [
    { t: ['Sur place {aulieu}, on se positionne discrètement, un équipage de chaque côté.', 'Arrivés {aulieu}, feux éteints. {u2} prend l\'arrière de la maison.'] },
    { t: 'Lampe torche en mouvement à l\'intérieur, au moins deux individus.' },
    { t: ['Un individu sort par l\'arrière ! En fuite à pied {vers}, {signal} !', 'Ils nous ont vus ! Un individu saute le grillage, il part {vers}, {signal}.'] },
    PANIC_POLICE,
    FOLLOW,
    { t: ['Suspect appréhendé dans le jardin voisin, un interpellé !', 'Individu interpellé par {u2} au bout de la rue, un interpellé.'] },
    { t: 'Le deuxième individu est toujours recherché, on quadrille le secteur.', p: 0.7 },
    { t: 'Point de situation : un interpellé, le butin est retrouvé dans un sac. Les propriétaires sont prévenus, constatations en cours.' },
  ],
  poursuite: [
    { t: ['Véhicule en visuel, refus d\'obtempérer ! Il prend {vers} à vive allure.', 'On a le véhicule en visuel {aulieu}, il refuse de s\'arrêter, il part {vers}.'] },
    { t: 'On le suit à distance, vitesse élevée, circulation faible. {u2}, prenez la parallèle.' },
    { t: 'Il grille le feu rouge, toujours {vers}. On garde le contact.', p: 0.8 },
    PANIC_POLICE,
    { t: ['Il perd le contrôle au rond-point, véhicule immobilisé ! Le conducteur part à pied, {signal}.', 'Véhicule abandonné en travers de la route, le conducteur s\'enfuit à pied, {signal}.'] },
    FOLLOW,
    { t: ['Suspect appréhendé ! Conducteur interpellé, un interpellé.', 'Individu rattrapé par {u2}, il est maîtrisé, un interpellé.'] },
    { t: 'Point de situation : un interpellé, pas de blessé. Le véhicule est signalé volé, dépanneuse demandée.' },
  ],
  violences: [
    { t: ['Sur place {aulieu}. On entend crier à l\'intérieur, on entre.', 'Arrivés {aulieu}, la porte est ouverte, cris dans le logement.'] },
    { t: 'On sépare les deux parties. Une personne dans chaque pièce.' },
    PANIC_POLICE,
    { t: ['Victime mise en sécurité chez une voisine, elle a un hématome au visage.', 'La victime est à l\'abri, elle est choquée, des traces de coups au bras.'], p: 0.8 },
    FOLLOW,
    { t: ['Auteur interpellé, il est calme maintenant. Un interpellé, on le ramène.', 'L\'individu est menotté, un interpellé, conduit au poste.'] },
    { t: 'Point de situation : un interpellé, la victime est prise en charge, les enfants sont chez la voisine. Plainte à suivre.' },
  ],
  colis: [
    { t: 'Sur place {aulieu}. Bagage abandonné confirmé, on établit un périmètre de sécurité de cent mètres.' },
    { t: 'On fait évacuer les commerces et les passants, {u2} dévie la circulation sur {lavoie}.' },
    { t: 'Personne ne réclame le bagage, les témoins ne l\'ont pas vu déposer. Les démineurs sont attendus.', p: 0.8 },
    { t: 'Les démineurs sont sur place, on leur passe la main. Tout le monde reste derrière le cordon.' },
    { t: 'Levée de doute : il s\'agit d\'un sac oublié, aucun danger. On rouvre la circulation.' },
  ],
  recherche: [
    { t: 'Sur place {aulieu}. On fait le point avec la famille, signalement diffusé à toutes les patrouilles.' },
    { t: 'On quadrille le secteur, {u2} part {vers}. Recherches dans les parcs et les abris.' },
    { t: 'Un témoin l\'aurait vue passer il y a vingt minutes {vers}.', p: 0.8 },
    { t: 'Maître-chien demandé, on élargit les recherches.', p: 0.7 },
    { t: ['Personne retrouvée saine et sauve, elle est un peu désorientée. On la ramène à la famille.', 'Personne retrouvée près de l\'arrêt de bus, elle va bien. Fin des recherches.'] },
  ],
  police: [
    { t: ['Sur place {aulieu}, on prend contact avec le requérant.', 'Arrivés {aulieu}, on fait le tour du secteur.'] },
    { t: ['Un témoin nous donne un signalement : {signal}, parti {vers}.', 'Pas d\'auteur sur place, il serait parti {vers}, {signal}.'] },
    PANIC_POLICE,
    { t: 'Recherches en cours dans le quartier, {u2} fait le tour par l\'autre côté.', p: 0.8 },
    FOLLOW,
    { t: ['Individu correspondant au signalement contrôlé, un interpellé.', 'Recherches négatives pour l\'instant, on reste sur le secteur.'] },
    { t: 'Point de situation : constatations faites, la victime est orientée pour le dépôt de plainte.' },
  ],
  feu: [
    { t: ['Reconnaissance : fumées noires en façade {aulieu}, feu visible au niveau du premier étage.', 'Arrivés {aulieu}, fumée importante qui sort par les fenêtres, on engage la reconnaissance.'] },
    { t: ['Établissement d\'une lance, binôme sous ARI engagé à l\'intérieur.', 'Une lance en attaque, un binôme sous appareil respiratoire part en reconnaissance.'] },
    { t: ['On demande l\'évacuation de l\'immeuble, {u2} fait sortir les occupants par l\'escalier.', 'Évacuation des voisins en cours, tout le monde au point de rassemblement.'], p: 0.8 },
    { t: ['Une personne évacuée, elle a inhalé des fumées, prise en charge par le VSAV.', 'Une victime retrouvée dans la chambre, sortie par le binôme, consciente.'], p: 0.7 },
    PANIC_FEU,
    { t: 'Coupure gaz et électricité effectuée.', p: 0.8 },
    FOLLOW,
    { t: ['Feu maîtrisé, pas de propagation aux logements voisins.', 'Feu maîtrisé. Pas d\'extension, on passe en phase de déblai.'] },
    { t: 'Déblai et ventilation en cours, contrôle à la caméra thermique.', p: 0.8 },
    { t: 'Point de situation : feu éteint, un logement détruit, occupants relogés par la mairie. Surveillance en cours.' },
  ],
  vegetation: [
    { t: 'Front de feu d\'environ deux cents mètres, poussé par le vent {vers}.' },
    { t: 'Une habitation menacée, on met en place une ligne de défense autour.' },
    { t: 'Établissement de deux lances en lisière, {u2} protège le flanc droit.', p: 0.8 },
    PANIC_FEU,
    { t: 'Le vent tourne, on se replie sur le chemin et on tient la lisière.', p: 0.7 },
    FOLLOW,
    { t: 'Feu fixé. Plus de progression.' },
    { t: 'Feu maîtrisé, environ {ha} hectares parcourus. On traite les lisières.' },
    { t: 'Point de situation : aucune habitation touchée, pas de victime. Surveillance pour la nuit.', p: 0.8 },
  ],
  'feu-petit': [
    { t: ['Véhicule entièrement embrasé {aulieu}, établissement d\'une lance.', 'Sur place {aulieu}, feu bien développé, on attaque à la lance.'] },
    { t: 'On tient les curieux à distance, risque d\'explosion des pneus.', p: 0.8 },
    { t: 'Feu éteint, refroidissement en cours.' },
    { t: 'Pas de victime. La police est prévenue pour l\'enquête, la chaussée est nettoyée.', p: 0.8 },
    { t: 'Point de situation : feu éteint, pas de propagation, on libère la voie.' },
  ],
  avp: [
    { t: ['Sur place {aulieu}, balisage en cours, circulation alternée.', 'Arrivés {aulieu}, véhicule sur le toit, on balise.'] },
    { t: 'Une victime incarcérée, consciente. On stabilise le véhicule, désincarcération en cours.' },
    { t: '{u2} calage et coupure batterie effectués, pas de fuite de carburant.', p: 0.8 },
    { t: 'Victime extraite, prise en charge, on la conditionne sur le plan dur.' },
    { t: 'Point de situation : une victime prise en charge, chaussée en cours de nettoyage, on rouvre une voie.' },
  ],
  secours: [
    { t: ['Sur place {aulieu}, victime localisée, on la prend en charge.', 'Arrivés {aulieu}, la victime est consciente, on commence le bilan.'] },
    { t: 'Prise des constantes en cours, victime mise sous oxygène.', p: 0.9 },
    { t: 'On la conditionne pour le brancardage, l\'accès est étroit.', p: 0.8 },
    { t: 'Victime stable, la famille est prévenue.' },
    { t: 'Point de situation : victime prise en charge, prête pour le transport.' },
  ],
  divers: [
    { t: ['Sur place {aulieu}, on sécurise la zone.', 'Arrivés {aulieu}, reconnaissance en cours.'] },
    { t: 'Balisage mis en place, on tient les curieux à distance.', p: 0.8 },
    { t: 'Travaux en cours, {u2} nous amène le matériel.' },
    { t: 'Plus de danger pour les personnes.' },
    { t: 'Point de situation : opération terminée, on remet les lieux en l\'état.' },
  ],
};

const SIGNALS = ['sweat noir à capuche, jean bleu', 'veste kaki et casquette rouge', 'blouson de cuir noir, barbe courte', 'survêtement gris, sac à dos', 'doudoune bleue, baskets blanches', 'tenue sombre, visage masqué'];
const VERS = ['vers la gare', 'vers le centre-ville', 'vers la zone commerciale', 'vers le parc'];
const MASC = ['boulevard', 'chemin', 'quai', 'cours', 'faubourg', 'lotissement', 'quartier', 'lieu-dit', 'rond-point', 'passage', 'square', 'mas', 'domaine', 'hameau'];
const FEM = ['rue', 'route', 'place', 'impasse', 'montée', 'traverse', 'résidence', 'voie', 'promenade', 'draille', 'cité', 'zone', 'petite', 'grande', 'rocade'];
const pickR = (arr, rnd) => (Array.isArray(arr) ? arr[Math.floor(rnd() * arr.length) % arr.length] : arr);
const fillT = (t, vars) => String(t).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

// variables de lieu pour une affaire : vraie adresse et vraie commune
export function placeVars(call, rnd = Math.random) {
  const L = call.location || call.loc || {};
  const commune = L.commune || 'la commune';
  const voie = L.voie || L.label || `route de ${commune}`;
  const aulieu = L.numero && L.voie ? `au ${L.numero} ${L.voie}` : L.voie ? `secteur ${L.voie}` : `sur ${commune}`;
  // « la rue… », « le chemin… », « l'avenue… »
  const w = voie.split(/\s+/)[0].toLowerCase();
  const art = /^[aeiouéèêh]/.test(w) ? 'l\'' : MASC.includes(w) ? 'le ' : FEM.includes(w) ? 'la ' : '';
  const lavoie = `${art}${voie}`;
  const delavoie = art === 'le ' ? `du ${voie}` : art ? `de ${art}${voie}` : `de ${voie}`;
  const dir = call.locDetails?.direction && call.locDetails.direction !== commune ? call.locDetails.direction : null;
  const vers = dir && rnd() < 0.6 ? `direction ${dir}` : pickR(VERS, rnd);
  const signal = String(call.ticket?.auteurDesc || '').trim() || pickR(SIGNALS, rnd);
  return { aulieu, voie, lavoie, delavoie, commune, vers, signal, n: 2 + Math.floor(rnd() * 3), ha: 2 + Math.floor(rnd() * 12) };
}

// Script d'une affaire (pur, déterministe avec un générateur aléatoire injecté)
export function buildScript(call, rnd = Math.random) {
  const kind = scriptKind(call.tpl);
  const vars = placeVars(call, rnd);
  const panicOn = rnd() < (PANIC_P[kind] || 0);
  const steps = [];
  const src = SCRIPTS[kind] || SCRIPTS.divers;
  src.forEach((s, i) => {
    if (s.panic) { if (panicOn) steps.push({ panic: s.panic, text: fillT(pickR(s.t, rnd), vars) }); return; }
    if (s.follow) { if (panicOn) steps.push({ follow: true }); return; }
    const must = i === 0 || i === src.length - 1 || (s.p ?? 1) >= 1;
    if (!must && rnd() >= s.p) return;
    steps.push({ text: fillT(pickR(s.t, rnd), vars), optional: !must });
  });
  return { kind, service: serviceOfKind(kind), vars, panic: panicOn, steps: steps.slice(0, 10) };
}

// Garde le nombre de messages qui tiennent dans la durée (4 à 10), en retirant d'abord les étapes facultatives
export function fitSteps(steps, durationMs, gap = MIN_GAP) {
  const max = Math.max(1, Math.min(10, Math.floor(durationMs / gap) + 1));
  const out = [...steps];
  for (let i = out.length - 2; out.length > max && i > 0; i--) if (out[i].optional) out.splice(i, 1);
  // encore trop long : on retire ce qui reste au milieu (jamais le bouton d'alerte ni sa suite)
  for (let i = out.length - 2; out.length > max && i > 0; i--) if (!out[i].panic && !out[i].follow) out.splice(i, 1);
  while (out.length > max) out.splice(out.length - 2, 1);
  return out;
}

// Instants (ms) des messages entre start et end, dans l'ordre, au moins `gap` entre deux
export function planTimes(n, start, end, rnd = Math.random, gap = MIN_GAP) {
  if (n <= 0) return [];
  const span = Math.max(0, end - start);
  const step = n > 1 ? Math.max(gap, span / (n - 1)) : 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    const jitter = n > 1 && step > gap ? (rnd() - 0.5) * Math.min(step - gap, step * 0.4) : 0;
    const t = Math.round(start + i * step + (i > 0 && i < n - 1 ? jitter : 0));
    out.push(Math.max(t, (out[i - 1] ?? -Infinity) + gap));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// En jeu
// ---------------------------------------------------------------------------------------------
const over = (call) => !!(call.closedAt || call.sceneDoneAt || call.phase === 'terminée');
const onScene = (call) => call.engaged.map(fleet.vehicle).filter((v) => v && v.callId === call.id && ON_SCENE.includes(v.status));
const rank = (svc, v) => { const i = (LEAD[svc] || []).indexOf(v.type); return i < 0 ? 99 : i; };
function speakers(call, svc) {
  const all = onScene(call);
  const mine = all.filter((v) => (svc === 'secours' ? ['pompiers', 'samu'].includes(serviceOf(v.type)) : serviceOf(v.type) === svc));
  return mine.sort((a, b) => rank(svc, a) - rank(svc, b) || a.id.localeCompare(b.id));
}

function followText(call, r) {
  if (!r) return 'Les renforts sont arrivés, situation reprise en main. Merci.';
  const sent = call.engageLog.filter((e) => e.t >= r.at).map((e) => fleet.vehicle(e.id)).filter(Boolean);
  const here = sent.filter((v) => ON_SCENE.includes(v.status)).map((v) => v.id);
  if (r.decision === 'refuse') return 'Bien reçu, on poursuit avec les effectifs sur place. On se replie à couvert en attendant.';
  if (r.decision === 'accepte' && here.length) return `Renfort sur place, ${here.join(', ')} avec nous. Situation reprise en main, merci.`;
  if (r.decision === 'accepte') return `Bien reçu, on tient la position en attendant ${sent.length ? sent.map((v) => v.id).join(', ') : 'le renfort'}.`;
  return 'Toujours en attente de renfort ! On tient comme on peut, faites vite.';
}

function post(call, st, text, svc) {
  const who = speakers(call, svc);
  if (!who.length) return false; // personne de ce service sur place : rien à dire
  const v = who[0], u2 = who.find((x) => x.id !== v.id)?.id || 'la deuxième équipe';
  const filled = fillT(text, { u2 });
  const msg = filled.charAt(0).toUpperCase() + filled.slice(1);
  if (st.panic) {
    call.tacPanic = fleet.urgentRenfort(call, v.id, st.panic, msg) || null;
    call.tacPanicAt = Date.now();
    return true;
  }
  fleet.radio(v.id, msg, call, 'tactique');
  return true;
}

function fire(call, st, svc) {
  if (over(call) || G.paused) return;
  const now = Date.now();
  if (call.tacLastAt && now - call.tacLastAt < MIN_GAP) { // pas de rafale : on décale
    call.sceneTimers?.push({ at: call.tacLastAt + MIN_GAP, fn: () => fire(call, st, svc) });
    return;
  }
  const text = st.follow ? followText(call, call.tacPanic) : st.text;
  if (post(call, st, text, svc)) call.tacLastAt = now;
}

export function startTactical(call, rnd = Math.random) {
  if (!call || call.tactical || over(call)) return null;
  const script = buildScript(call, rnd);
  const start = Date.now() + Math.max(15000, realMs(60));
  const end = (call.sceneEndAt || Date.now() + realMs(1200)) - Math.max(15000, realMs(45));
  const steps = fitSteps(script.steps, end - start);
  const times = planTimes(steps.length, start, end, rnd);
  call.tactical = { kind: script.kind, steps: steps.length };
  call.sceneTimers ||= [];
  steps.forEach((st, i) => call.sceneTimers.push({ at: times[i], fn: () => fire(call, st, script.service) }));
  return { ...script, steps, times };
}

bus.on('scene:start', ({ call }) => { try { startTactical(call); } catch (e) { console.warn('tactique', e); } });
// l'équipe qui a appuyé sur le bouton d'alerte accuse réception de la décision du centre
bus.on('renfort:update', (call) => {
  const r = call?.tacPanic;
  if (!r || !r.decision || r.tacAck || over(call)) return;
  r.tacAck = true;
  call.sceneTimers?.push({ at: Date.now() + 4000, fn: () => {
    if (over(call) || !fleet.vehicle(r.from)) return;
    fleet.radio(r.from, r.decision === 'accepte' ? 'Bien reçu le renfort, merci ! On tient en attendant.' : 'Bien reçu… on se débrouille avec ce qu\'on a.', call, 'tactique');
  } });
});
