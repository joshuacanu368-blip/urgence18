// Questions des examens de grade : un niveau par examen (n = numéro du grade visé, de 1 à 6),
// de plus en plus difficile, surtout en secourisme. Chaque examen a SES questions : aucune n'est commune
// à deux examens. Un examen tire 8 questions parmi les 10 de son niveau (les mêmes reviennent seulement
// si on repasse un examen raté). Une bonne réponse par question (index dans « r », mélangé à l'affichage).
// Contenu pédagogique général (gestes de premiers secours grand public) ; le reste est fictif.
export const QUESTIONS = [
  // ---------- Examen 1 : Opérateur (les bases) ----------
  { n: 1, q: 'Quelle est la toute première information à obtenir lors d\'un appel ?', r: ['Le nom de l\'appelant', 'L\'adresse exacte de l\'événement', 'L\'âge de la victime', 'La marque de la voiture'], ok: 1 },
  { n: 1, q: 'Quel est le numéro d\'urgence européen, valable partout en Europe ?', r: ['15', '17', '112', '114'], ok: 2 },
  { n: 1, q: 'Le 15 correspond à…', r: ['La police', 'Le SAMU', 'Les pompiers', 'Les urgences pour personnes sourdes'], ok: 1 },
  { n: 1, q: 'Le 17 correspond à…', r: ['La police / gendarmerie', 'Le SAMU', 'Les pompiers', 'Le centre antipoison'], ok: 0 },
  { n: 1, q: 'Que veut dire VSAV ?', r: ['Véhicule de secours et d\'assistance aux victimes', 'Voiture spéciale d\'accès aux villes', 'Véhicule de soutien anti-vol', 'Véhicule sanitaire avec vérin'], ok: 0 },
  { n: 1, q: 'Une personne ne répond pas mais respire. Quelle position conseiller ?', r: ['Assise', 'Debout', 'Position latérale de sécurité (PLS)', 'Sur le ventre, bras écartés'], ok: 2 },
  { n: 1, q: 'Feu d\'huile dans une casserole : que faut-il dire ?', r: ['Jeter un verre d\'eau dessus', 'Couvrir avec un couvercle et couper le feu', 'Souffler dessus', 'Porter la casserole dehors'], ok: 1 },
  { n: 1, q: 'Pourquoi demander un numéro de rappel ?', r: ['Pour la facture', 'Pour pouvoir recontacter l\'appelant si besoin', 'Pour l\'envoyer à la presse', 'Ce n\'est pas utile'], ok: 1 },
  { n: 1, q: 'Une personne âgée est tombée et a mal à la hanche. Que conseiller ?', r: ['La relever tout de suite', 'Ne pas la bouger, la couvrir', 'Lui donner à boire', 'La faire marcher'], ok: 1 },
  { n: 1, q: 'Quelqu\'un voit une personne se noyer. Que lui dire ?', r: ['Sauter tout de suite', 'Ne pas se mettre à l\'eau, lancer un objet qui flotte', 'Partir chercher de l\'aide en voiture', 'Filmer la scène'], ok: 1 },

  // ---------- Examen 2 : Opérateur qualifié ----------
  { n: 2, q: 'Un FPT sert surtout à…', r: ['Transporter des blessés', 'Éteindre les incendies', 'Couper les arbres', 'Faire la circulation'], ok: 1 },
  { n: 2, q: 'Face à un appelant paniqué, il faut d\'abord…', r: ['Raccrocher', 'Crier plus fort que lui', 'Le rassurer et poser des questions simples', 'Lui passer un collègue'], ok: 2 },
  { n: 2, q: 'Que signifie « engager les moyens » ?', r: ['Les acheter', 'Les envoyer sur l\'intervention', 'Les réparer', 'Les ranger à la caserne'], ok: 1 },
  { n: 2, q: 'Le SMUR, c\'est…', r: ['Une équipe médicale avec un médecin', 'Un camion de pompiers', 'Une voiture de police', 'Un service de dépannage'], ok: 0 },
  { n: 2, q: 'Un appel arrive au 18 pour un cambriolage en cours. Que faire ?', r: ['Raccrocher', 'Informer la police (17) et lui transmettre', 'Envoyer un FPT', 'Dire de rappeler demain'], ok: 1 },
  { n: 2, q: 'Fuite de gaz dans une maison : que ne faut-il surtout pas faire ?', r: ['Sortir', 'Allumer ou éteindre la lumière', 'Fermer le gaz au compteur', 'Prévenir les voisins'], ok: 1 },
  { n: 2, q: 'Hémorragie importante : que faire faire au témoin ?', r: ['Mettre de la glace', 'Appuyer fort sur la plaie avec un linge propre', 'Laver la plaie à l\'eau', 'Faire boire la victime'], ok: 1 },
  { n: 2, q: 'Maux de tête et nausées chez toute une famille, chaudière allumée : on pense à…', r: ['Une gastro', 'Une intoxication au monoxyde de carbone', 'Une allergie', 'Une insolation'], ok: 1 },
  { n: 2, q: 'Monoxyde de carbone suspecté : premier conseil ?', r: ['Fermer les fenêtres', 'Aérer et sortir du logement', 'Monter le chauffage', 'Aller se coucher'], ok: 1 },
  { n: 2, q: 'Une victime d\'accident de moto a mal au dos. Conseil ?', r: ['Retirer son casque tout de suite', 'Ne pas la bouger, ne pas retirer le casque', 'La faire asseoir', 'La mettre debout'], ok: 1 },

  // ---------- Examen 3 : Opérateur confirmé ----------
  { n: 3, q: 'Arrêt cardiaque : rythme des compressions thoraciques chez l\'adulte ?', r: ['30 par minute', '60 par minute', '100 à 120 par minute', '200 par minute'], ok: 2 },
  { n: 3, q: 'Comment faire vérifier qu\'une personne inconsciente respire ?', r: ['Lui pincer le bras', 'Basculer sa tête en arrière, puis regarder, écouter et sentir pendant 10 secondes au plus', 'Lui mettre un miroir devant la bouche pendant 2 minutes', 'Lui prendre le pouls au poignet'], ok: 1 },
  { n: 3, q: 'Brûlure de la main par de l\'eau bouillante : que conseiller ?', r: ['Mettre des glaçons directement dessus', 'Mettre du beurre ou de la crème', 'Arroser à l\'eau tempérée pendant au moins 10 minutes', 'Percer les cloques'], ok: 2 },
  { n: 3, q: 'Accouchement imminent : quelles questions sont essentielles ?', r: ['Le prénom du bébé', 'Le terme, les contractions, la poche des eaux', 'La couleur de la chambre', 'Le groupe sanguin du père'], ok: 1 },
  { n: 3, q: 'Feu d\'appartement, cage d\'escalier enfumée : que conseiller ?', r: ['Descendre vite par l\'escalier', 'Rester chez soi, porte fermée, linges mouillés en bas', 'Prendre l\'ascenseur', 'Ouvrir toutes les portes'], ok: 1 },
  { n: 3, q: 'Un appelant ne connaît pas l\'adresse, sur une route de campagne. Que faire ?', r: ['Abandonner', 'Demander des repères, le sens de circulation et utiliser la géolocalisation', 'Envoyer les secours au hasard', 'Lui demander de rappeler plus tard'], ok: 1 },
  { n: 3, q: 'Coup de chaleur chez une personne âgée : que faire ?', r: ['La couvrir', 'La rafraîchir, la mettre au frais', 'Lui donner un café', 'La faire marcher dehors'], ok: 1 },
  { n: 3, q: 'Plusieurs appels pour le même événement : que faire ?', r: ['Engager des moyens pour chaque appel', 'Les rattacher à la même affaire et compléter les informations', 'Ignorer les suivants', 'Raccrocher à tous'], ok: 1 },
  { n: 3, q: 'Un engin n\'est pas le plus proche disponible. Conséquence ?', r: ['Aucune', 'Les secours arrivent plus tard', 'Il arrive plus vite', 'C\'est obligatoire'], ok: 1 },
  { n: 3, q: 'Pourquoi transmettre la fiche aux engins en route ?', r: ['Pour décorer', 'Pour qu\'ils sachent ce qui les attend avant d\'arriver', 'C\'est interdit', 'Pour remplir la radio'], ok: 1 },

  // ---------- Examen 4 : Chef de salle adjoint ----------
  { n: 4, q: 'Signes d\'un AVC à repérer au téléphone ?', r: ['Fièvre et toux', 'Visage qui tombe, bras faible, troubles de la parole', 'Démangeaisons', 'Mal aux dents'], ok: 1 },
  { n: 4, q: 'AVC : pourquoi demander l\'heure du début des signes ?', r: ['Pour le rapport', 'Parce que certains traitements dépendent du délai', 'Ce n\'est pas utile', 'Pour prévenir la famille'], ok: 1 },
  { n: 4, q: 'Arrêt cardiaque : un défibrillateur (DAE) est disponible. Quand l\'utiliser ?', r: ['Seulement si un médecin est présent', 'Tout de suite, en suivant ses instructions vocales, sans arrêter le massage avant qu\'il le demande', 'Après 30 minutes de massage', 'Jamais sans l\'accord de la famille'], ok: 1 },
  { n: 4, q: 'Massage cardiaque chez l\'adulte : de combien doit s\'enfoncer la poitrine ?', r: ['1 à 2 cm', '5 à 6 cm', '10 à 12 cm', 'Le moins possible'], ok: 1 },
  { n: 4, q: 'Un témoin formé fait aussi le bouche-à-bouche sur un adulte : quel rythme ?', r: ['5 compressions puis 1 insufflation', '15 compressions puis 1 insufflation', '30 compressions puis 2 insufflations', '100 compressions puis 10 insufflations'], ok: 2 },
  { n: 4, q: 'Un adulte s\'étouffe, ne peut plus parler ni tousser : que faire faire ?', r: ['Lui donner de l\'eau', 'Jusqu\'à 5 claques dans le dos, puis jusqu\'à 5 compressions abdominales', 'L\'allonger sur le dos et attendre', 'Lui taper sur la tête'], ok: 1 },
  { n: 4, q: 'Saignement de nez abondant : que conseiller ?', r: ['Pencher la tête en arrière', 'Se moucher, pencher la tête en avant et comprimer les narines 10 minutes', 'S\'allonger à plat', 'Mettre du coton très loin dans le nez'], ok: 1 },
  { n: 4, q: 'Réaction allergique grave avec gonflement du visage : la personne a un stylo d\'adrénaline. Conseil ?', r: ['Attendre les secours sans rien faire', 'L\'utiliser comme prévu par son médecin', 'Lui donner à manger', 'La faire courir'], ok: 1 },
  { n: 4, q: 'Attaque armée : premier conseil à une personne cachée ?', r: ['Sortir pour voir', 'Rester cachée, téléphone en silencieux', 'Appeler ses amis', 'Crier pour se faire entendre'], ok: 1 },
  { n: 4, q: 'Une voiture emportée par une crue, conducteur sur le toit. Quel moyen est adapté ?', r: ['Une échelle', 'Une équipe de sauvetage aquatique (ou un hélicoptère)', 'Un véhicule léger', 'Une dépanneuse'], ok: 1 },

  // ---------- Examen 5 : Chef de salle ----------
  { n: 5, q: 'Douleur dans la poitrine « qui serre », qui part dans le bras gauche et la mâchoire : conseil ?', r: ['Faire monter les escaliers pour voir', 'Mettre la personne au repos, assise ou demi-assise, sans effort', 'Lui faire prendre une douche froide', 'Lui donner un repas copieux'], ok: 1 },
  { n: 5, q: 'Diabétique en malaise, conscient et capable d\'avaler : que conseiller ?', r: ['Une injection d\'insuline', 'Du sucre : morceaux de sucre ou jus de fruit sucré', 'Rien à manger ni à boire', 'Un verre d\'eau gazeuse'], ok: 1 },
  { n: 5, q: 'Crise convulsive en cours : que faire faire ?', r: ['Maintenir fermement ses bras et ses jambes', 'Lui mettre un objet entre les dents', 'Ne pas la tenir, écarter ce qui peut la blesser, protéger sa tête, PLS après la crise', 'Lui jeter de l\'eau au visage'], ok: 2 },
  { n: 5, q: 'Un nourrisson s\'étouffe, ne crie plus et ne respire plus : que faire faire ?', r: ['Le secouer par les pieds', 'Jusqu\'à 5 claques dans le dos, à plat ventre sur l\'avant-bras, puis 5 compressions sur la poitrine avec 2 doigts', 'Compressions abdominales comme pour un adulte', 'Lui faire boire du lait'], ok: 1 },
  { n: 5, q: 'Arrêt cardiaque chez un enfant : par quoi un témoin formé commence-t-il ?', r: ['Par 5 insufflations, puis le massage', 'Par 100 compressions sans s\'arrêter', 'Par la PLS', 'Par le faire boire'], ok: 0 },
  { n: 5, q: 'Doigt sectionné : que faire du morceau ?', r: ['Le jeter', 'Le mettre directement dans la glace', 'L\'emballer dans un sac propre, placé dans un second sac contenant de la glace', 'Le laver à l\'alcool'], ok: 2 },
  { n: 5, q: 'Hémorragie d\'un membre : quand faut-il un garrot ?', r: ['Toujours, dès la moindre coupure', 'Quand l\'appui direct est impossible ou n\'arrête pas le saignement', 'Jamais', 'Seulement pour un saignement de nez'], ok: 1 },
  { n: 5, q: 'Nombreuses victimes : quel plan est déclenché ?', r: ['Plan vigipirate', 'Plan NOVI (nombreuses victimes)', 'Plan vacances', 'Plan canicule'], ok: 1 },
  { n: 5, q: 'Le plan ORSEC sert à…', r: ['Organiser les secours lors d\'une catastrophe', 'Organiser les vacances', 'Gérer la circulation', 'Recruter des pompiers'], ok: 0 },
  { n: 5, q: 'Feu de forêt poussé par le vent vers des maisons : conseil aux habitants ?', r: ['Partir en voiture au milieu des fumées', 'Rester confinés dans la maison, portes et volets fermés', 'Aller voir le feu', 'Ouvrir les fenêtres'], ok: 1 },

  // ---------- Examen 6 : Officier CTA-CODIS (expert) ----------
  { n: 6, q: 'Dans quel ordre les secouristes font-ils leurs bilans ?', r: ['Complémentaire, puis urgence vitale, puis circonstanciel', 'Circonstanciel, puis urgence vitale, puis complémentaire', 'Urgence vitale seulement', 'Peu importe l\'ordre'], ok: 1 },
  { n: 6, q: 'Chez un adulte, quelle fréquence respiratoire est un signe de détresse vitale ?', r: ['Entre 12 et 20 par minute', 'Moins de 6 ou plus de 30 par minute', 'Exactement 16 par minute', 'Aucune, seul le pouls compte'], ok: 1 },
  { n: 6, q: 'Femme enceinte inconsciente qui respire : sur quel côté la mettre en PLS ?', r: ['Sur le côté gauche', 'Sur le côté droit', 'Sur le ventre', 'Sur le dos, jambes surélevées'], ok: 0 },
  { n: 6, q: 'Une brûlure est grave notamment quand la cloque est plus grande que…', r: ['Une pièce de 1 centime', 'La moitié de la paume de la main de la victime', 'Le corps entier', 'Un ongle'], ok: 1 },
  { n: 6, q: 'Un garrot vient d\'être posé : que faut-il absolument noter ?', r: ['La couleur du garrot', 'L\'heure de pose', 'Le nom du témoin', 'La météo'], ok: 1 },
  { n: 6, q: 'Personne coincée sous une lourde charge depuis plusieurs heures : conseil ?', r: ['Soulever la charge tout de suite à plusieurs', 'Ne pas la dégager soi-même, attendre les secours médicalisés', 'La tirer par les bras', 'La faire boire beaucoup'], ok: 1 },
  { n: 6, q: 'Personne très froide, somnolente, retrouvée dehors en hiver : que conseiller ?', r: ['La frictionner fort et lui donner de l\'alcool', 'La mettre dans un bain brûlant', 'L\'isoler du sol, la couvrir, la bouger avec douceur', 'La faire courir pour la réchauffer'], ok: 2 },
  { n: 6, q: 'Morsure de vipère : que ne faut-il surtout pas faire ?', r: ['Rester calme et au repos', 'Retirer bagues et bracelets', 'Inciser, sucer la plaie ou poser un garrot', 'Appeler les secours'], ok: 2 },
  { n: 6, q: 'Un enfant a avalé un produit ménager : que conseiller ?', r: ['Le faire vomir', 'Lui faire boire du lait', 'Ne pas le faire vomir, ne rien faire boire, garder l\'emballage', 'Attendre de voir s\'il a mal'], ok: 2 },
  { n: 6, q: 'Personne pendue encore suspendue, sans danger pour le témoin : premier geste ?', r: ['Ne rien toucher en attendant la police', 'La dépendre en soutenant le corps, puis vérifier conscience et respiration', 'Prendre une photo', 'Couper la corde sans la retenir'], ok: 1 },
];
