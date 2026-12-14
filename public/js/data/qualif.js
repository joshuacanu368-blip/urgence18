// Arborescence de qualification à trois niveaux : Domaine > Catégorie > Motif
export const QUALIF = {
  'Incendie': {
    'Habitation': ['Feu de cuisine', 'Feu d\'appartement', 'Feu de maison', 'Feu de cave', 'Feu de cheminée'],
    'Voie publique': ['Feu de véhicule', 'Feu de poubelle'],
    'Lieux publics': ['Fumée dans un établissement', 'Feu d\'établissement recevant du public'],
    'Espaces naturels': ['Feu de végétation', 'Feu de broussailles'],
    'Agricole / industriel': ['Feu de bâtiment agricole', 'Feu de bâtiment industriel'],
  },
  'Secours à personne': {
    'Domicile': ['Malaise', 'Chute / accident domestique', 'Perte de connaissance', 'Difficultés respiratoires',
      'Accouchement imminent', 'Intoxication au monoxyde de carbone', 'Détresse psychologique'],
    'Voie publique': ['Accident de circulation', 'Malaise sur la voie publique', 'Chute sur la voie publique'],
    'Lieux publics': ['Malaise dans un lieu public', 'Blessé dans un lieu public', 'Détresse psychologique', 'Accouchement imminent'],
    'Milieu aquatique': ['Personne en difficulté dans l\'eau', 'Noyade'],
    'Milieu naturel / isolé': ['Personne blessée en milieu isolé', 'Malaise en lieu isolé'],
    'Travail': ['Accident du travail'],
  },
  'Opérations diverses': {
    'Voie publique': ['Accident de circulation (dégâts matériels)', 'Arbre tombé', 'Obstacle sur la chaussée'],
    'Eau': ['Inondation', 'Fuite d\'eau'],
    'Animaux': ['Animal en difficulté', 'Nid d\'insectes'],
    'Personnes': ['Personne bloquée', 'Ouverture de porte'],
    'Risques technologiques': ['Risque électrique', 'Fuite de gaz'],
    'Météorologie': ['Événement météorologique'],
  },
  'Police / gendarmerie': {
    'Atteintes aux personnes': ['Agression sur la voie publique', 'Rixe', 'Violences intrafamiliales', 'Prise d\'otage / séquestration', 'Harcèlement / personne suivie', 'Disparition inquiétante'],
    'Atteintes aux biens': ['Cambriolage en cours', 'Vol à main armée', 'Vol de véhicule', 'Vol simple / vol à l\'étalage', 'Vol à l\'arraché', 'Escroquerie / vol par ruse', 'Dégradations / vandalisme'],
    'Ordre public': ['Individu menaçant / armé', 'Tapage / différend', 'Individu suspect / rôdeur', 'Rodéo urbain'],
    'Circulation': ['Conduite dangereuse', 'Délit de fuite'],
    'Terrorisme': ['Attaque armée / tuerie de masse', 'Colis suspect'],
  },
  'Aide médicale urgente': {
    'Détresse vitale': ['Arrêt cardio-respiratoire', 'Accident vasculaire cérébral', 'Douleur thoracique', 'Détresse respiratoire', 'Hémorragie grave'],
    'Nombreuses victimes': ['Afflux de blessés (plan blanc / NOVI)'],
  },
};

export const GRAVITE = ['Non évaluée', 'Faible', 'Modérée', 'Sérieuse', 'Grave', 'Urgence absolue'];

// Les 8 raccourcis : chacun modifie réellement la fiche et la proposition de moyens
export const SHORTCUTS = [
  { id: 'VL', label: 'VL', icon: '🚗', title: 'Véhicule léger impliqué', add: { VSR: 1 } },
  { id: 'PL', label: 'PL', icon: '🚛', title: 'Poids lourd impliqué', add: { VSR: 1, FPT: 1, VL: 1 } },
  { id: 'inconscience', label: 'Inconscience', icon: '😶', title: 'Victime inconsciente', add: { SMUR: 1 }, gravite: 4 },
  { id: 'hemorragie', label: 'Hémorragie', icon: '🩸', title: 'Hémorragie', add: { SMUR: 1 }, gravite: 4 },
  { id: 'electrique', label: 'Risque électrique', icon: '⚡', title: 'Risque électrique', add: { VL: 1 } },
  { id: 'propagation', label: 'Propagation', icon: '🔥', title: 'Risque de propagation', add: { FPT: 1, VL: 1 } },
  { id: 'secteur', label: 'Secteur difficile', icon: '⛰️', title: 'Secteur difficile d\'accès', add: { VTU: 1 } },
  { id: 'nombreuses', label: 'Nombreuses victimes', icon: '👥', title: 'Nombreuses victimes', add: { VSAV: 2, VL: 1, SMUR: 1 }, gravite: 5 },
  { id: 'arme', label: 'Arme', icon: '🔫', title: 'Individu armé', add: { PS: 1, BAC: 1 }, gravite: 4 },
  { id: 'otages', label: 'Otages', icon: '⛓️', title: 'Personnes retenues / retranché', add: { RAID: 1, PS: 1 }, gravite: 5 },
];

// Moyens de base proposés selon le motif (aide à la décision, le joueur reste maître de l'engagement)
export const BASE_MOYENS = {
  'Feu de cuisine': { FPT: 1 }, 'Feu d\'appartement': { FPT: 2, EPA: 1, VSAV: 1, VL: 1 }, 'Feu de maison': { FPT: 2, VSAV: 1, VL: 1 },
  'Feu de cave': { FPT: 2, VSAV: 1, VL: 1 }, 'Feu de cheminée': { FPT: 1 },
  'Feu de véhicule': { FPT: 1 }, 'Feu de poubelle': { FPT: 1 },
  'Fumée dans un établissement': { FPT: 1, VSAV: 1, VL: 1 }, 'Feu d\'établissement recevant du public': { FPT: 2, EPA: 1, VSAV: 1, VL: 1 },
  'Feu de végétation': { CCF: 2, VL: 1 }, 'Feu de broussailles': { CCF: 1 },
  'Feu de bâtiment agricole': { FPT: 2, CCF: 1, VL: 1 }, 'Feu de bâtiment industriel': { FPT: 2, EPA: 1, VSAV: 1, VL: 1 },
  'Malaise': { VSAV: 1 }, 'Chute / accident domestique': { VSAV: 1 }, 'Perte de connaissance': { VSAV: 1 },
  'Difficultés respiratoires': { VSAV: 1 }, 'Accouchement imminent': { VSAV: 1 }, 'Intoxication au monoxyde de carbone': { VSAV: 1, FPT: 1 },
  'Détresse psychologique': { VSAV: 1 }, 'Accident de circulation': { VSAV: 1, VSR: 1, FPT: 1 },
  'Malaise sur la voie publique': { VSAV: 1 }, 'Chute sur la voie publique': { VSAV: 1 },
  'Malaise dans un lieu public': { VSAV: 1 }, 'Blessé dans un lieu public': { VSAV: 1 },
  'Personne en difficulté dans l\'eau': { VSAV: 1, VPL: 1 }, 'Noyade': { VSAV: 1, VPL: 1, SMUR: 1 }, 'Accident du travail': { VSAV: 1 }, 'Personne blessée en milieu isolé': { VSAV: 1, HELI: 1 }, 'Malaise en lieu isolé': { VSAV: 1, HELI: 1 },
  'Accident de circulation (dégâts matériels)': { VSR: 1 }, 'Arbre tombé': { VTU: 1 }, 'Obstacle sur la chaussée': { VTU: 1 },
  'Inondation': { VTU: 1 }, 'Fuite d\'eau': { VTU: 1 }, 'Animal en difficulté': { VTU: 1 }, 'Nid d\'insectes': { VTU: 1 },
  'Personne bloquée': { VTU: 1 }, 'Ouverture de porte': { VTU: 1 }, 'Risque électrique': { FPT: 1, VL: 1 }, 'Fuite de gaz': { FPT: 1, VL: 1 },
  'Événement météorologique': { VTU: 1, FPT: 1 },
  'Agression sur la voie publique': { PS: 1, BAC: 1, VSAV: 1 }, 'Rixe': { PS: 2, VSAV: 1 }, 'Violences intrafamiliales': { PS: 2 },
  'Prise d\'otage / séquestration': { PS: 2, BAC: 1, RAID: 1, VSAV: 1 }, 'Cambriolage en cours': { PS: 1, BAC: 1 },
  'Vol à main armée': { PS: 1, BAC: 1 }, 'Vol de véhicule': { PS: 1 }, 'Individu menaçant / armé': { PS: 1, BAC: 1 }, 'Tapage / différend': { PS: 1 },
  'Harcèlement / personne suivie': { PS: 1 }, 'Disparition inquiétante': { PS: 2 }, 'Vol simple / vol à l\'étalage': { PS: 1 }, 'Vol à l\'arraché': { PS: 1, BAC: 1 },
  'Escroquerie / vol par ruse': { PS: 1 }, 'Dégradations / vandalisme': { PS: 1 }, 'Individu suspect / rôdeur': { PS: 1 }, 'Rodéo urbain': { PS: 1, BAC: 1 },
  'Conduite dangereuse': { PS: 1 }, 'Délit de fuite': { PS: 1, VSAV: 1 },
  'Attaque armée / tuerie de masse': { PS: 2, BAC: 1, RAID: 1, VSAV: 3, SMUR: 2, VL: 1 }, 'Colis suspect': { PS: 1, VL: 1 },
  'Arrêt cardio-respiratoire': { SMUR: 1, VSAV: 1 }, 'Accident vasculaire cérébral': { VSAV: 1 }, 'Douleur thoracique': { SMUR: 1, VSAV: 1 },
  'Détresse respiratoire': { VSAV: 1, SMUR: 1 }, 'Hémorragie grave': { SMUR: 1, VSAV: 1 }, 'Afflux de blessés (plan blanc / NOVI)': { SMUR: 2, VSAV: 3, VL: 1 },
};
