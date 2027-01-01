// Appels en doublon (V3) : pendant une grosse affaire (prise d'otages, feu d'immeuble, accident),
// d'autres personnes appellent pour LE MÊME événement, au même endroit.
// Le bon réflexe : rattacher l'appel à l'affaire déjà ouverte (bouton « 🔗 Rattacher »), recueillir
// les informations en plus, et ne pas engager de nouveaux moyens.
// Ces appels n'arrivent jamais seuls : ils suivent l'appel principal (voir DOUBLONS).

const base = (parentId, o) => ({ hidden: true, doublon: parentId, difficulte: 2, lieu: 'rue', profils: ['homme', 'femme', 'calme'], transport: false, duree: 600, ...o });

export const SCENARIOS_DOUBLONS = [
  base('prise-otage', {
    id: 'prise-otage-passant', titre: 'Prise d\'otages : un passant appelle', domaine: 'Police / gendarmerie', categorie: 'Atteintes aux personnes', motif: 'Prise d\'otage / séquestration',
    accept: [['Police / gendarmerie', 'Atteintes aux personnes', 'Prise d\'otage / séquestration'], ['Police / gendarmerie', 'Ordre public', 'Individu menaçant / armé']],
    brief: 'Un passant voit la prise d\'otages depuis la rue. C\'est la même affaire : rattachez l\'appel et notez ce qu\'il voit.',
    intro: ['Allô la police ? Il se passe quelque chose dans {etab} ! Les gens sont par terre, il y a un homme avec une arme !', 'Allô ? Je suis devant {etab}… il y a un type armé dedans, il a fermé les portes !'],
    facts: {
      what: 'Je passais devant {etab}, j\'ai vu par la vitrine un homme avec une arme, il criait, et les gens étaient couchés par terre.',
      weapon: 'Une arme de poing, je crois. Un pistolet noir.', suspect: 'Un homme seul, la quarantaine, un blouson marron.',
      hostages: 'Je ne sais pas combien… plusieurs personnes, des clients, la caissière.', count: 'D\'ici je ne vois pas de blessé.',
      safe: 'Je suis de l\'autre côté de la rue, caché derrière une voiture.', still_there: 'Oui, il est toujours dedans, les portes sont fermées.',
      shots: 'Non, je n\'ai pas entendu de coup de feu.', access: 'Il y a un parking derrière, avec une porte de livraison.',
      evolution: 'Il fait les cent pas derrière la vitrine, il parle au téléphone.',
    },
    key: ['what', 'where', 'weapon', 'suspect', 'safe'],
    advice: { expected: ['secure', 'no_confront'], good: ['stay_line', 'keep_eye', 'help_coming'] },
    moyens: { required: { PS: 2, BAC: 1, RAID: 1 } }, gravite: 5, risques: ['Individu armé', 'Personnes retenues / retranché'],
    bilan: 'Témoignage recueilli et rattaché à l\'affaire de prise d\'otages.',
  }),
  base('prise-otage', {
    id: 'prise-otage-voisin', titre: 'Prise d\'otages : un voisin entend tout', domaine: 'Police / gendarmerie', categorie: 'Atteintes aux personnes', motif: 'Prise d\'otage / séquestration',
    accept: [['Police / gendarmerie', 'Atteintes aux personnes', 'Prise d\'otage / séquestration'], ['Police / gendarmerie', 'Ordre public', 'Individu menaçant / armé']],
    lieu: 'erp', profils: ['agee', 'femme', 'homme'],
    brief: 'Un voisin entend l\'homme armé. C\'est la même affaire : rattachez l\'appel, il peut vous dire ce que l\'homme réclame.',
    intro: ['Allô… j\'habite juste au-dessus du magasin… il y a un homme qui hurle en bas, il dit qu\'il a une arme…', 'Police ? J\'entends crier en bas de chez moi, dans {etab}… quelqu\'un retient des gens !'],
    facts: {
      what: 'J\'entends un homme qui crie très fort, il dit qu\'il ne laissera sortir personne. Et des gens qui pleurent.',
      demands: 'Il crie qu\'il veut parler à sa femme, qu\'on lui a pris ses enfants.', shots: 'Tout à l\'heure il y a eu un gros bruit… je ne sais pas si c\'est un coup de feu.',
      safe: 'Je suis chez moi, au premier, j\'ai fermé à clé.', hostages: 'Je ne les vois pas, mais j\'entends plusieurs voix.',
      suspect: 'Je ne le vois pas, j\'entends juste sa voix, un homme.', still_there: 'Oui, il crie toujours.',
      evolution: 'Il s\'est calmé un peu, il parle moins fort.',
    },
    key: ['what', 'where', 'demands', 'safe'],
    advice: { expected: ['stay_inside', 'no_confront'], good: ['door', 'stay_line', 'help_coming'] },
    moyens: { required: { PS: 2, BAC: 1, RAID: 1 } }, gravite: 5, risques: ['Individu armé', 'Personnes retenues / retranché'],
    bilan: 'Témoignage du voisin rattaché à l\'affaire : revendications de l\'auteur transmises aux négociateurs.',
  }),
  base('feu-appartement', {
    id: 'feu-appartement-temoin', titre: 'Feu d\'immeuble : un voisin d\'en face appelle', domaine: 'Incendie', categorie: 'Habitation', motif: 'Feu d\'appartement',
    accept: [['Incendie', 'Habitation', 'Feu d\'appartement']], profils: ['femme', 'homme', 'agee', 'panique'],
    brief: 'Quelqu\'un voit le même feu depuis l\'immeuble d\'en face. Rattachez l\'appel à l\'affaire en cours, sans envoyer d\'engins en plus.',
    intro: ['Allô les pompiers ? Il y a de la fumée qui sort d\'un immeuble en face de chez moi !', 'Vite ! L\'immeuble d\'en face brûle, il y a des flammes à une fenêtre !'],
    facts: {
      what: 'Dans l\'immeuble d\'en face, il y a des flammes qui sortent d\'une fenêtre au {etageFeu}e étage, et beaucoup de fumée noire.',
      fire: 'C\'est un appartement au {etageFeu}e étage, ça sort par la fenêtre.', smoke: 'Une grosse fumée noire, ça monte le long de la façade.',
      inside: 'Je vois des gens qui sortent en bas de l\'immeuble. Et il y a quelqu\'un qui fait des signes à une fenêtre plus haut !',
      count: 'Je ne vois pas de blessé d\'ici.', safe: 'Je suis chez moi, dans l\'immeuble d\'en face, il n\'y a pas de danger ici.',
      building: 'Un immeuble d\'environ cinq étages.', spread: 'Les flammes montent vers l\'étage du dessus.',
      evolution: 'Ça brûle de plus en plus fort, la fumée est énorme.',
    },
    key: ['what', 'where', 'fire', 'inside'],
    advice: { expected: [], good: ['help_coming', 'keep_eye', 'stay_line'] },
    moyens: { required: { FPT: 2, EPA: 1, VSAV: 1, VL: 1 } }, gravite: 4, risques: ['propagation'],
    bilan: 'Témoignage rattaché au feu d\'appartement : une personne se signalait à une fenêtre des étages supérieurs.',
  }),
  base('avp-vl-arbre', {
    id: 'avp-vl-arbre-temoin', titre: 'Accident : un autre automobiliste appelle', domaine: 'Secours à personne', categorie: 'Voie publique', motif: 'Accident de circulation',
    accept: [['Secours à personne', 'Voie publique', 'Accident de circulation']], lieu: 'route', profils: ['homme', 'femme', 'ado', 'calme'],
    brief: 'Un deuxième témoin appelle pour le même accident. Rattachez l\'appel et vérifiez qu\'il n\'y a pas d\'autre victime.',
    intro: ['Allô ? Je viens de passer devant un accident, une voiture dans un arbre !', 'Bonjour, il y a une voiture encastrée dans un platane sur la route, il y a déjà quelqu\'un arrêté.'],
    facts: {
      what: 'Une voiture est dans un arbre, l\'avant est complètement enfoncé. Quelqu\'un s\'est déjà arrêté, il est au téléphone.',
      vehicles: 'Une seule voiture, grise.', count: 'Je crois qu\'il n\'y a que le conducteur.',
      hazards: 'Il y a de l\'huile partout sur la route, attention pour vos camions.', safe: 'Je me suis garé plus loin, avec les warnings.',
      trapped: 'Je ne sais pas, je ne me suis pas approché.', evolution: 'Il y a des voitures qui ralentissent, ça bouchonne un peu.',
    },
    key: ['what', 'where', 'count', 'hazards'],
    advice: { expected: ['signal'], good: ['secure', 'help_coming'] },
    moyens: { required: { VSAV: 1, VSR: 1, FPT: 1 } }, gravite: 4, risques: ['VL'],
    bilan: 'Témoignage rattaché à l\'accident : huile sur la chaussée signalée aux engins.',
  }),
];

// Appels en plus qui suivent l'appel principal (after : secondes après le décroché ; chance : probabilité)
export const DOUBLONS = {
  'prise-otage': [{ tpl: 'prise-otage-passant', after: 40, chance: 0.9 }, { tpl: 'prise-otage-voisin', after: 85, chance: 0.75 }],
  'feu-appartement': [{ tpl: 'feu-appartement-temoin', after: 45, chance: 0.7 }],
  'avp-vl-arbre': [{ tpl: 'avp-vl-arbre-temoin', after: 50, chance: 0.5 }],
};
