// Moteur de dialogue hors ligne : compréhension des phrases de l'opérateur (intentions),
// mémoire de l'appel, stress, révélation progressive des informations et réactions naturelles.
// Fonctionne sans Internet ; si Ollama est présent, ai.js reformule la réponse avec un vrai modèle de langue.
import { norm, pick, chance, fill, clamp } from './util.js';
import { stylize, randomName } from './data/people.js';

// ------------------------------------------------------------------
// 1. Intentions
// ------------------------------------------------------------------
// Conseils (impératifs). Les formes négatives sont testées en premier et "consomment" le texte.
const ADVICE = [
  ['silence', /(silencieux|mode silence|vibreur|baissez (le|la) (son|volume|sonnerie|luminosite)|coupez (le son|la sonnerie|le vibreur|la luminosite)|ne parlez pas|chuchotez|parlez (tout |tres )?bas|parlez doucement|ne faites (pas|aucun|plus) (de )?bruit|sans bruit|en silence|tapez (sur )?une touche|repondez (juste )?par oui ou (par )?non)/],
  ['no_confront', /(ne vous interposez pas|n'intervenez pas|ne (le|la|les) (suivez|poursuivez|provoquez|affrontez|retenez) (pas|surtout pas)|ne jouez pas (les|au) heros?|ne cherchez pas a (l'|les )?(arreter|attraper|retenir|raisonner|desarmer)|laissez (le|la|les) partir|ne vous montrez pas|n'ouvrez (pas|surtout pas) (la porte|a personne)|ne (lui|leur) repondez pas|ne sortez pas de (votre )?cachette)/],
  ['hide', /(cachez vous|restez cache|restez cachee|planquez vous|enfermez vous|restez enferme|barricadez|verrouillez|fermez (la porte )?a cle|bloquez la porte|mettez quelque chose (devant|contre) la porte|eloignez vous des (portes|fenetres)|ne bougez pas de (votre|la) cachette|restez ou vous etes|couchez vous (par terre|au sol))/],
  ['no_stairs', /(ne (prenez|descendez|utilisez|empruntez) (pas|surtout pas|jamais) (l'|par l')?escalier|pas par l'escalier|n'empruntez pas l'escalier|n'utilisez pas l'ascenseur)/],
  ['stay_inside', /(restez (chez vous|a l'interieur|dans (votre|l') ?appartement|enferme|dedans|confine|dans la maison|a l'abri chez vous)|ne sortez (pas|surtout pas)|ne quittez pas (votre|l') ?(appartement|logement|maison)|confinez|calfeutrez vous)/],
  ['no_go_water', /(n'allez pas dans l'eau|ne (sautez|plongez|descendez|allez|rentrez|entrez|mettez) (pas|surtout pas|jamais)|ne vous mettez pas (a l'eau|en danger)|restez sur (la berge|le bord|le chemin)|n'y allez pas|ne prenez (pas|aucun) (de )?risques?|ne touchez pas l'eau|qu'il ne saute pas|empechez (le|la|les) de (sauter|descendre|y aller))/],
  ['no_water', /(pas d'eau|ne (jetez|mettez|versez) (pas|surtout pas|jamais) (d'|de l')eau|jamais d'eau|surtout pas d'eau|sans eau)/],
  ['no_approach', /(ne (le |la |l')?(retirez|enlevez|arrachez|retire|enleve) (pas|surtout pas|rien)|n'(enlevez|arrachez) (pas|rien)|n'approchez pas|ne vous approchez (pas|surtout pas)|ne touchez (pas|surtout pas|a rien|jamais)|n'y touchez pas|empechez (les gens|quiconque|personne)|que personne ne (s'approche|touche)|interdisez)/],
  ['no_move', /(tenez (lui )?(sa |la )tete|maintenez (sa |la )tete|ne (le|la|les|lui) (bougez|deplacez|mobilisez|relevez|touchez|levez|sortez) (pas|surtout pas)|ne bougez pas (la victime|le blesse)|ne pas (le|la) (bouger|deplacer|relever)|laissez (le|la)( bien)? (allonge|allongee|comme|par terre|au sol|ou)|qu'(il|elle) ne bouge pas|ne pas bouger|surtout pas bouger|evitez de (le|la) (bouger|deplacer)|ne (le|la) faites pas (bouger|lever|relever)|qu'(il|elle) reste allonge|qu'(il|elle) ne se releve pas|ne l'aidez pas a se relever)/],
  ['stay_still', /(ne bougez (pas|plus|surtout pas)(?! (la|le|les|lui|de la cachette|de votre cachette)\b)|restez (allonge|allongee|immobile|tranquille|assis|assise)\b)/],
  ['cool', /(rincez|refroidissez|eau (froide|fraiche|tiede)|sous l'eau|sous le robinet|arrosez la brulure|faites couler de l'eau)/],
  ['no_food', /(ne (lui )?donnez (rien|pas) a (boire|manger)|rien a (boire|manger)|ne pas (boire|manger)|pas a boire)/],
  ['no_smoke', /(ne fumez pas|pas de cigarette|n'allumez (rien|pas)|pas d'etincelle|pas de flamme)/],
  ['no_force', /(ne forcez pas|n'essayez pas d'ouvrir|ne (tentez|essayez) pas de (sortir|forcer|ouvrir)|n'ouvrez pas les portes|restez dans (la cabine|l'ascenseur)|ne sortez pas de l'ascenseur)/],
  ['pls', /(\bpls\b|position laterale|sur le cote|tournez (le|la) sur le cote|basculez (le|la))/],
  ['cpr', /(massage cardiaque|commencez (le |la |les )?(massage|reanimation|compressions)|\bmassage\b|massez|masser|compressions? thoraciques?|appuyez (fort )?(au milieu de|sur) (la )?(poitrine|thorax|sternum)|reanimation|defibrillateur|\bdae\b|30 compressions|comptez avec moi|mains l'une sur l'autre)/],
  ['towel', /(serviettes? (propres?|seches?)|linges? propres?|draps? propres?|preparez (des )?(serviettes|linges)|sechez le bebe|bebe contre (sa|la) mere|peau contre peau|ne tirez pas sur le bebe)/],
  ['compress', /(appuyez (fort |tres fort )?sur (la|sa) (plaie|blessure|coupure)|comprimez|point de compression|appuyez fort|ne relachez pas|linge propre sur la plaie|tissu propre)/],
  ['breath_check', /(regardez s'(il|elle) respire|(oreille|joue) (pres de|contre|au dessus de) (sa|la) bouche|verifiez (qu'(il|elle)|s'il|si elle) respire|regardez (son ventre|sa poitrine)|verifiez sa respiration|ecoutez sa respiration|approchez votre joue)/],
  ['secure', /(eloignez|reculez|mettez vous (en securite|a l'abri|a l'ecart)|restez (a l'ecart|a distance|loin|en retrait)|ne restez pas (a cote|pres|la)|faites reculer|ecartez (vous|les gens)|mettez les gens a l'abri|mettez vous en securite)/],
  ['door', /(fermez (bien )?(la|les|toutes les) portes?|refermez|fermer la porte|porte fermee)/],
  ['evacuate', /(fuyez|enfuyez vous|courez|echappez vous|sauvez vous|partez (vite|loin|de la)|sortez|evacuez|evacuer|quittez (le|la|les|votre)|faites sortir|sortir (de|tout le monde|dehors)|allez dehors|tout le monde dehors|allez a l'exterieur)/],
  ['wet_towel', /(serviettes? mouillees?|linges? mouilles?|chiffons? mouilles?|bas de la porte|calfeutrez)/],
  ['signal_window', /(montrez vous|signalez vous|faites vous voir|manifestez vous|faites des signes|au balcon|a la fenetre)/],
  ['aerate', /(ouvrez (les|la|toutes les|grand les) fenetres?|aerez|aerer|ventilez|courant d'air|ouvrez tout)/],
  ['cut_power', /(coupez (le |l'|la |les )?(courant|electricite|gaz|compteur|disjoncteur|chaudiere|chauffage|appareil|alimentation|tout)|disjoncteur|fermez (le gaz|la vanne|le robinet)|eteignez (la|le) (chaudiere|chauffage|plaque|gaz|feu|appareil|chauffe))/],
  ['lid', /(couvercle|couvrez (la casserole|la poele)|etouffe[zr]|torchon (mouille|humide)|couverture anti)/],
  ['position', /(installez|asseyez|assis|demi assis|semi assis|allongez|allonger|position (confortable|assise|demi|semi)|jambes surelevees|surelevez|mettez (le|la) en position|sur le dos)/],
  ['no_effort', /(aucun effort|pas d'effort|au repos|qu'(il|elle) (se repose|reste assis|reste tranquille|ne bouge plus|arrete tout)|ne (le|la) faites pas marcher|qu'(il|elle) ne fasse (pas|aucun))/],
  ['warm', /(couvrez|couverture|au chaud|rechauffez|plaid|manteau)/],
  ['signal', /(triangle|warning|feux de detresse|gilet|balis|protegez la zone|faites ralentir|signalez l'accident)/],
  ['stay_line', /(restez en ligne|ne raccrochez pas|gardez le telephone|je reste avec vous|restez avec moi|je reste en ligne|restez au telephone|ne coupez pas)/],
  ['help_coming', /((je|nous|on) (vous )?(envoie|envoyons|envoyer|ai envoye|avons envoye|fais partir|ai engage|declenche)|j'ai (envoye|engage|declenche|fait partir)|les (pompiers|secours|policiers|gendarmes|ambulanciers|medecins|equipes|collegues|renforts) (arrivent|viennent|sont en route|vont arriver|sont partis|sont prevenus|sont en chemin|sont la dans)|secours (arrivent|sont en route|sont partis|vont arriver|sont prevenus|sont engages|sont en chemin)|on (vous )?envoie|j'envoie|nous envoyons|on arrive|pompiers arrivent|une equipe|ambulance|en route|ils arrivent|j'engage|on engage|ils sont partis|ils sont en chemin|on vient|on va venir|quelqu'un arrive|(seront|sont|serons) la dans|arrivent dans|dans (\d+|quelques|cinq|dix|deux|trois) minutes)/],
  ['open_access', /(ouvrez (la porte|le portail|l'acces|aux secours)|deverrouillez|allumez (la lumiere|les lumieres|l'eclairage)|quelqu'un (en bas|dehors|devant|pour (guider|accueillir|ouvrir))|accueillir les secours|attendez les (pompiers|secours|ambulanciers|policiers|gendarmes)|guidez les secours|attendez les secours (devant|en bas|dehors)|faites signe aux secours|descendez ouvrir|enfermez (le chien|les animaux)|attachez le chien|preparez (les|ses) (medicaments|ordonnances|papiers))/],
  ['calm_talk', /(parlez (lui|avec lui|avec elle)|restez (pres|a cote|avec|aupres) (de )?(lui|elle)|ne (le|la) laissez pas( tout)? seule?|ne partez pas|gardez le contact|rassurez (le|la)|soyez a ses cotes|tenez lui la main|parlez lui|qu'(il|elle) ne reste pas seule?|restez calme avec (lui|elle))/],
  ['throw_float', /(jetez (lui )?(quelque chose|une bouee|un objet|une corde)|bouee|qui flotte|une corde|tendez (une|un) (branche|baton|corde)|objet flottant)/],
  ['keep_eye', /(ne (le|la) quittez pas des yeux|gardez (le|la) en vue|gardez un oeil|surveillez|reperez (ou|l'endroit)|ne (le|la) perdez pas de vue|observez|notez ou)/],
];

const SOCIAL = [
  ['hold', /(ne quittez pas|patientez|un instant|une seconde|je vous mets en attente|deux secondes|ne bougez pas je reviens)/],
  ['reassure', /(calmez|du calme|respirez (calmement|doucement|profondement|lentement)|doucement|je suis la|ca va aller|ne vous inquietez pas|on s'occupe|je vous aide|on va vous aider|je comprends|restez calme|gardez votre calme|vous faites (tres )?bien|c'est tres bien|tres bien|bravo|vous avez bien fait|vous vous en sortez bien|tout va bien se passer|ca va bien se passer|ca va bien aller|pas de panique|on est la|\brespirez\b)/],
  ['repeat', /(repetez|pas compris|vous pouvez repeter|je n'ai pas entendu|parlez plus fort|articulez|redites|redire)/],
  ['end', /(au revoir|je vais raccrocher|je raccroche|on va raccrocher|vous pouvez raccrocher|bonne (journee|soiree))/],
  ['thanks', /\bmerci\b/],
  ['greet', /\b(bonjour|bonsoir|allo|j'ecoute)\b/],
];

// Questions -> clés de faits. L'ordre compte (le plus spécifique d'abord).
const QUESTIONS = [
  ['callback', /(numero de (telephone|portable|tel)|votre numero|vous rappeler|rappeler|vous joindre|numero (ou|pour) vous)/],
  ['cp', /(code postal)/],
  ['gps', /(gps|coordonnees|latitude|longitude|position (sur|de) (votre|ton) telephone|localisation (sur|de) (votre|ton) telephone|application (de )?(plan|carte))/],
  // Police / gendarmerie / crises
  ['can_talk', /(vous pouvez parler|pouvez vous parler|on peut vous entendre|(il|ils|elle) peu(t|vent) vous entendre|vous etes cache|vous etes a l'abri|ou etes vous cache|vous etes en securite la ou vous etes)/],
  ['hostages', /(otage|retenu|sequestr|combien de personnes (avec vous|retenues|enfermees|a l'interieur)|combien de gens (avec vous|a l'interieur))/],
  ['shots', /(coups? de feu|\btirs?\b|ca tire|ils? tirent|il tire|detonation|des balles|rafale)/],
  ['weapon', /(\barmes?\b|couteau|pistolet|fusil|revolver|kalach|cutter|batte|avec quoi (il|ils|elle))/],
  ['suspect', /(portait quoi|porte quoi|(il|elle) (porte|portait)|tenue|taille|grand ou petit|couleur de peau|age de l'(auteur|individu)|signalement|description|decrivez|(me |nous )?(le|la|les) decrire|decri\w* (l'|le |la |les |cet |cette |ces |ce )?(auteur|agresseur|individu|homme|femme|type|gars|personne|voleur|cambrioleur|braqueur|tireur|suspect|mec)|(a )?quoi (il|elle|ils|elles) ressembl|ressembl\w* a quoi|habill|vetement|corpulence|il est comment|ils sont comment|cagoul|capuche|(l'auteur|l'agresseur|l'individu|le suspect) (est|il est|ressemble))/],
  ['fled', /(((il|ils|elle|elles) (est|sont|s'est|se sont) )?(parti|partie|partis|parties|enfui|enfuie|enfuis|alle|allee|alles|fila|file|sauve|sauves|courus?|roule)s? (dans quelle direction|de quel cote|par ou|vers ou|ou)|quelle direction (il|ils|elle|elles) (a|ont) pris|parti par ou|partis? (par|dans|vers|en)|direction de fuite|direction (il|ils|elle) (a|ont|est|sont) (pris|parti)|enfui|en fuite|\bfui\b|par ou (il|ils|elle|elles)|vehicule de fuite|comment (il|ils) (est|sont) parti|ils sont partis|il est parti)/],
  ['still_there', /((l'auteur|l'agresseur|l'individu|le type|les types|les voleurs|les cambrioleurs|les braqueurs|le tireur|les tireurs|le voleur|la voleuse|ils|il|elles|elle) (est|sont) (toujours|encore) (la|sur place|present|presente|presents|a l'interieur|dans|chez|avec vous)|(toujours|encore) (sur place|present|presents|dans la maison|dans le batiment)|vous (le|la|les) (retenez|tenez|avez) (toujours|encore))/],
  ['demands', /(qu'est ce qu'(il|ils) (veut|veulent|demande|demandent)|(il|ils) (demande|demandent|reclame|reclament|exige|exigent|veut|veulent) (quelque chose|quoi|de l'argent|a parler)|(il|ils) (dit|disent|crie|crient) quoi|revendication|exigence|qu'est ce qu'(il|ils) (dit|disent|crie|crient))/],
  ['since', /(ca fait longtemps|longtemps|il y a combien de (temps|minutes|heures)|depuis (quand|combien)|combien de temps|ca fait combien|ca a commence quand|quand est ce que ca|c'est arrive quand|a quelle heure)/],
  ['vehicles', /(combien de (voitures|vehicules)|quels? (vehicules?|voitures?)|vehicule|voiture|camion|moto|poids lourd|scooter|vl ou pl|type de vehicule)/],
  ['terme', /(terme|combien de mois|mois de grossesse|date prevue|enceinte de)/],
  ['contractions', /(contraction)/],
  ['waters', /(poche des eaux|perdu les eaux|les eaux)/],
  ['premier', /(premier (enfant|bebe|accouchement)|deja (eu )?(des enfants|accouche)|combien d'enfants)/],
  ['surface', /(surface|superficie|hectare|metres carres|la taille|quelle taille|c'est grand)/],
  ['wind', /(\bvent\b|mistral)/],
  ['count', /(vous etes combien|combien vous etes|combien etes vous|quelqu'un d'autre|d'autres gens|vous etes seule?|(il|elle) est seule? (dans|a)|combien (de (victimes|blesses|personnes|gens)|y a|il y a|etes|sont|de personnes)|nombre de|plusieurs (victimes|personnes|blesses)|d'autres (blesses|victimes|personnes)|une seule personne|qu'une personne|y a t il des blesses|il y a des blesses|des blesses)/],
  ['gender', /(homme ou (une )?femme|femme ou (un )?homme|c'est un homme|c'est une femme|un garcon ou une fille|une fille ou un garcon|de quel sexe|le sexe)/],
  ['vname', /(son nom|son prenom|comment (il|elle) s'appelle|comment s'appelle|nom de la victime|il s'appelle comment|elle s'appelle comment)/],
  ['name', /(votre nom|comment vous vous appelez|vous vous appelez comment|qui est a l'appareil|c'est de la part|nom de famille|vous etes qui|qui etes vous|votre prenom|qui je vous prie)/],
  ['who', /(qui est la victime|de la famille|un parent|vous etes sa|vous etes son|de (votre|ta) famille|un proche|un voisin|une voisine|votre (mari|femme|epouse|compagne|compagnon|pere|mere|fils|fille|enfant|frere|soeur|grand pere|grand mere|ami|amie|collegue)|c'est qui|qui est ce|c'est votre|vous (le|la) connaissez|lien avec|qui est concerne|de qui s'agit)/],
  ['age', /(adulte ou (un )?enfant|enfant ou (un )?adulte|c'est un (enfant|bebe|nourrisson|ado|adolescent|adulte)|personne agee|(il|elle) est (vieux|vieille|jeune|age|agee)|quel age|son age|age a t (il|elle)|age de la victime|(il|elle) a quel age|combien d'annees|\bans\b)/],
  ['conscious', /(conscien|dans les pommes|dans les vapes|tombe dans les|vous m'entendez|tu m'entends|(il|elle) bouge|bouge (encore|toujours|un peu)|repond|reagit|(il|elle) (vous )?parle|vous parle|ouvre les yeux|reveille|connaissance|evanoui|vous entend|les yeux ouverts)/],
  ['breathing', /(respir(?!ez)|souffl|poitrine se souleve|ventre se souleve|ventre bouge)/],
  ['bleeding', /(saign|\bsang\b|hemorrag|plaie|coupure)/],
  // douleur notée de 0 à 10 (avant « pain », qui prendrait le mot « douleur »)
  ['painscale', /((de |entre )?(0|zero|1|un) (a|et) (10|dix)\b|sur (une )?(echelle de )?(10|dix)\b|\bsur (10|dix)\b|echelle (de (la )?douleur|de (0|zero|1|un)\b)|(evalue\w*|note\w*|chiffre\w*) (la |votre |sa |ta |cette )?douleur|combien (sur|de) (10|dix)|intensite (de )?(la |sa |votre )?douleur|douleur (de |entre )(0|zero|1|un)\b|entre (0|zero|1|un)\s*$|^\s*et (10|dix)\b)/],
  ['pain', /(vous avez mal|s'est fait mal|se sont fait mal|s'est blesse|quelqu'un (est|de) blesse|personne (est|de) blesse|vous allez bien|ca va vous|avez vous mal|vous etes blesse|etes vous blesse|vous n'etes pas blesse|vous vous etes fait mal|(il|elle) est blesse|blessee? (ou|a|au)|blessures?\b|douleur|(il|elle) a mal|mal (ou|a quel|au|a la|aux)|ou a t (il|elle) mal|souffre|se plaint|ou est ce qu'(il|elle) a mal)/],
  ['history', /(antecedent|deja eu (ca|ce|cela|un|une)|deja arrive|premiere fois|deja fait (ca|un|une)|coeur|tension|cholesterol|\bavc\b|infarctus|operee?|chirurgi|hospitalis|problemes? de sante|soucis? de sante|des maladies|(il|elle) est (cardiaque|diabetique|asthmatique|epileptique|malade)|traitement|medicament|maladie|malade du|diabet|cardiaque|probleme de sante|suivi pour|allergi|asthm|epilep|pathologie)/],
  ['fall', /(est tombe|chute|glisse|comment (il|elle) est tombe)/],
  ['trapped', /(coince|incarcer|bloque dans|peut sortir|peuvent sortir|sortir (du|de la) (vehicule|voiture)|portiere|prisonnier)/],
  ['stairs', /(escalier|cage d'escalier)/],
  ['inside', /((les gens|tout le monde|ils) (sont|est) (tous )?sortis?|quelqu'un (a l'interieur|dedans|dans le|dans la|de bloque)|personne (a l'interieur|dedans)|des gens (dedans|a l'interieur)|occupants?|tout le monde est sorti|tout le monde (a|est) evacue|reste (du monde|quelqu'un)|il y a du monde|encore dedans|des personnes (dedans|a l'interieur|dans))/],
  ['spread', /(propag|s'etend|etendu|taille du feu|ampleur|progresse|menac|maisons? (a cote|proche)|habitations?|ca se rapproche|a cote d'autres)/],
  ['smoke', /(fumee|enfume|odeur)/],
  ['fire', /(qu'est ce qui brule|qui brule|ce qui brule|des flammes|\bfeu\b|flamme|brule|incendie)/],
  ['cables', /(cable|fil electrique|ligne electrique|poteau)/],
  ['hazards', /(danger|\bgaz\b|bouteille|produits?|fuite|carburant|essence|risque|electri|huile|toxique|explos)/],
  ['water', /(hauteur d'eau|combien d'eau|niveau de l'eau|l'eau monte|profond|de l'eau|combien de centimetres)/],
  ['visible', /(vous (le|la) voyez|toujours visible|vous l'apercevez|voyez la victime|vous (le|la) voyez toujours|ou est (il|elle) dans l'eau)/],
  ['current', /(courant|derive|emporte)/],
  ['symptoms', /(symptome|fievre|temperature|(il|elle) est (tout )?(chaud|chaude|brulant|brulante|froid|froide|glace)|frissons?|tremble|mal a la tete|maux de tete|nausee|vomi|vertige|etourdi|comment vous sentez|comment vous vous sentez)/],
  ['heating', /(chauffage|chaudiere|chauffe eau|poele|brasero|groupe electrogene|appareil de chauffage|appareil)/],
  ['animal', /(animaux|animal|quel animal|chien|chat|cheval|vache)/],
  ['with', /(quelqu'un avec vous|vous etes avec|etes vous avec|a cote de (lui|elle)|(il|elle) est seule?|vous etes (pres|aupres) de)/],
  ['danger', /(a (mange|avale|bu|ingere) (quelque chose|quoi|un|une|des)|a fait quelque chose|en danger|a pris quelque chose|des medicaments|blesse(e)? lui meme)/],
  ['alcohol', /(alcool|\bbu\b|drogue|consomme)/],
  ['health', /(malaise|malade|tout le monde va bien|(il|elle) va bien|ca va (tout le monde|les personnes)|etat de sante|personnes? fragiles?|enceinte)/],
  ['alarm', /(alarme|bouton d'appel|ascensoriste|societe de maintenance)/],
  ['color', /(couleur|levres|teint|pale|bleu|(il|elle) est (tout )?(blanc|blanche|gris|grise)|transpir|sueur|moite)/],
  ['treatment', /(pompe|ventoline|inhalateur|il a pris|elle a pris)/],
  ['safe', /(vous etes dehors|vous etes sorti|en securite|a l'abri|vous etes loin|a quelle distance|bas cote|vous etes ou par rapport)/],
  ['signs', /(panneau|repere|qu'est ce que vous voyez|vous voyez quoi|que voyez vous|autour de vous|a cote de quoi|pres de quoi|devant quoi|magasin|enseigne|reconnaissable|batiment proche|plaque)/],
  ['street', /(nom de la rue|quelle rue|quelle avenue|nom de la voie|quel chemin|quel boulevard|nom de la place|dans quelle rue|quelle route|nom de la route|numero de la route|quelle departementale)/],
  ['road', /(direction|dans quel sens|vous alliez|vous venez d'ou|vous veniez|allez vers|en venant de|sortie de|rond point|\bborne\b|kilometre|nationale|departementale|autoroute)/],
  ['floor', /(quelle piece|\bpiece\b|etage|appartement|\bappart|numero de porte|quelle porte|quel batiment|batiment [a-z]\b|niveau)/],
  ['access', /(digicode|code d'acces|code de la porte|code porte|\bcode\b|interphone|acces|portail|comment (on )?(entre|rentre|accede)|nom sur l'interphone|sonnette)/],
  ['building', /(maison|immeuble|pavillon|type de batiment|quel genre de batiment|combien d'etages)/],
  ['commune', /(commune|quelle ville|la ville|village|localite|dans quelle ville|quel endroit de|ville)/],
  ['number', /(numero|quel numero|a quel numero|le numero)/],
  ['where', /(adresse|(vous )?(m'|nous )?appelez d'ou|vous appelez d'ou|ou se trouve|ou se situe|ou ca se trouve|ou il se trouve|ou elle se trouve|vous habitez|habitez ou|vous residez|chez vous c'est ou|vous etes ou exactement|ou etes vous|ou vous etes|vous etes ou|ou ca se passe|ou se passe|ou est ce que (vous|ca|c'est)|ou exactement|quel endroit|localisation|ou vous trouvez|vous trouvez ou|ou vous situez|ou est la victime|ou est (il|elle)|lieu|vous etes a quel endroit|c'est ou|ou ca|ou c'est|vous etes chez)/],
  ['evolution', /(comment va (la victime|le blesse|la personne|votre|le monsieur|la dame|l'enfant|le bebe)|aggrave|empire|(c'est|ca va) (pire|mieux)|s'ameliore|ca change|et la|et maintenant|comment (il|elle|ca) va|ca evolue|toujours pareil|ca s'arrange|ca empire|quelle est la situation|il se passe quoi|du nouveau|ou en est|vous en etes ou|la situation|ca donne quoi)/],
  ['what', /(qu'est ce qu'(il|elle) a\b|(il|elle) a quoi|c'est grave|accident de quoi|quel (genre|type) d'accident|(ca )?s'est passe comment|comment ca s'est passe|quelle est (votre|l') ?urgence|votre urgence|quelle urgence|pour quelle urgence|dites moi tout|s'est passe quoi|il se passe quoi|vous (m'|nous )?appelez pour quoi|appelez pour (quoi|quelle)|c'est pour quoi|que se passe|qui vous arrive|ce qui vous arrive|qu'est ce qui (lui|vous) arrive|pour quelle raison|pourquoi vous (nous )?appelez|comment (c'est|ca s'est|c'est) (arrive|passe)|comment ca (est )?arrive|ce qui est arrive|qu'est ce qui s'est passe|qu'est ce qui se passe|qu'est ce qu'il se passe|qu'est ce qu'il y a|quel est le probleme|que s'est il passe|qu'y a t il|racontez|expliquez|dites moi ce qui|je vous ecoute|pourquoi vous appelez|c'est pour quoi|quel est le souci|qu'est ce qui arrive|ce qui s'est passe|motif|c'est quoi le probleme|qu'est ce qui ne va pas|il se passe quoi|que puis je|en quoi puis je|qu'est ce que je peux faire pour vous|que vous arrive|quoi exactement|a quel sujet)/],
];

const ALIASES = { treatment: ['history'], heating: ['appliance'], appliance: ['heating'], animal: ['animals'], animals: ['animal'], stairs: ['smoke'], cables: ['hazards'],  health: ['conscious'], current: ['what'], visible: ['evolution'], with: ['what'] };

// Questions clés qui servent à décrire l'appel (affichées dans l'évaluation)
// « à le supermarché » -> « au supermarché »
const aLe = (x) => (/^le /i.test(x) ? 'au ' + x.slice(3) : /^les /i.test(x) ? 'aux ' + x.slice(4) : 'à ' + x);
export const FACT_LABELS = {
  what: 'Nature de l\'événement', where: 'Adresse', commune: 'Commune', cp: 'Code postal', number: 'Numéro', street: 'Nom de la voie',
  signs: 'Repères', road: 'Sens de circulation', floor: 'Étage / appartement', access: 'Accès / digicode', building: 'Type de bâtiment',
  callback: 'Numéro de rappel', name: 'Identité de l\'appelant', count: 'Nombre de victimes', age: 'Âge', conscious: 'Conscience',
  breathing: 'Respiration', bleeding: 'Saignement', pain: 'Douleur', painscale: 'Douleur de 0 à 10', history: 'Antécédents', since: 'Début des symptômes',
  trapped: 'Incarcération', vehicles: 'Véhicules impliqués', fire: 'Ce qui brûle', smoke: 'Fumées', inside: 'Personnes à l\'intérieur',
  spread: 'Propagation', hazards: 'Risques particuliers', terme: 'Terme de la grossesse', contractions: 'Contractions', waters: 'Poche des eaux',
  premier: 'Premier enfant', symptoms: 'Symptômes', heating: 'Appareil de chauffage', surface: 'Surface', wind: 'Vent',
  visible: 'Victime visible', current: 'Courant', water: 'Hauteur d\'eau', animal: 'Animal', with: 'Présence auprès de la victime',
  danger: 'Mise en danger', health: 'État des personnes', gps: 'Coordonnées GPS', color: 'Teint / sueurs', fall: 'Circonstances de la chute',
  alcohol: 'Alcool / produits', alarm: 'Alarme / maintenance', treatment: 'Traitement pris', vname: 'Nom de la victime', who: 'Lien avec la victime',
  safe: 'Sécurité de l\'appelant', evolution: 'Évolution', stairs: 'Escalier', cables: 'Câbles / réseau électrique',
  gender: 'Sexe de la victime', weapon: 'Arme', suspect: 'Signalement de l\'auteur', fled: 'Direction de fuite', still_there: 'Auteur toujours sur place', hostages: 'Nombre de personnes retenues',
  shots: 'Tirs / détonations', demands: 'Paroles / revendications de l\'auteur', can_talk: 'Sécurité de l\'appelant (peut-il parler ?)',
};

export const ADVICE_LABELS = {
  secure: 'Mise en sécurité / éloignement', no_approach: 'Ne pas approcher / ne pas toucher', door: 'Fermer les portes', evacuate: 'Évacuer',
  stay_inside: 'Rester confiné, porte fermée', no_stairs: 'Ne pas emprunter l\'escalier enfumé', wet_towel: 'Calfeutrer avec des linges mouillés',
  signal_window: 'Se signaler à la fenêtre', no_move: 'Ne pas mobiliser la victime', no_effort: 'Mise au repos, aucun effort', position: 'Installer la victime',
  pls: 'Position latérale de sécurité', breath_check: 'Vérifier la respiration', cpr: 'Massage cardiaque guidé', compress: 'Compression de la plaie',
  towel: 'Préparer des linges propres', warm: 'Couvrir la victime', no_food: 'Ne rien donner à boire ni manger', cut_power: 'Couper énergie / appareil',
  no_water: 'Ne jamais jeter d\'eau sur de l\'huile', lid: 'Étouffer avec un couvercle', aerate: 'Aérer', signal: 'Baliser / se signaler',
  stay_line: 'Rester en ligne', help_coming: 'Annoncer l\'arrivée des secours', open_access: 'Faciliter l\'accès des secours', calm_talk: 'Rester auprès de la personne',
  no_go_water: 'Ne pas se mettre à l\'eau', throw_float: 'Lancer un objet flottant', keep_eye: 'Garder la victime en vue', no_smoke: 'Pas de flamme / cigarette',
  no_force: 'Ne pas forcer les portes',
  hide: 'Rester caché / se barricader', silence: 'Téléphone en silencieux, parler à voix basse', no_confront: 'Ne pas intervenir / ne pas poursuivre l\'auteur',
};
// Conseils équivalents (dire l'un compte pour l'autre)
const ADVICE_EQUIV = { hide: ['stay_inside'], stay_inside: ['hide'], stay_still: ['no_move'] };

const ADVICE_ACK = {
  secure: ['D\'accord, je recule.', 'OK, je m\'éloigne.', 'D\'accord, je fais reculer les gens.'],
  no_approach: ['D\'accord, je n\'y touche pas.', 'OK, personne ne s\'approche.'],
  door: ['D\'accord, je ferme la porte.', 'Voilà, j\'ai fermé la porte.'],
  evacuate: ['D\'accord, on sort !', 'OK, on sort tout de suite.'],
  stay_inside: ['D\'accord… je reste chez moi, porte fermée.', 'D\'accord, je ne sors pas.'],
  no_stairs: ['D\'accord, je ne descends pas.'], wet_towel: ['D\'accord, je mets des serviettes mouillées sous la porte.'],
  signal_window: ['D\'accord, je me mets à la fenêtre pour qu\'on me voie.'],
  no_move: ['D\'accord, on ne {le} bouge pas.', 'OK, je {le} laisse comme ça.'],
  no_effort: ['D\'accord, {il} reste tranquille, sans bouger.'], position: ['D\'accord, je l\'installe.', 'Voilà, {il} est installé{e}.'],
  pls: ['D\'accord… je {le} tourne sur le côté… voilà, c\'est fait.', 'Comme ça ? Sur le côté… OK, c\'est fait.'],
  breath_check: ['Attendez je regarde…'],
  cpr: ['D\'accord… j\'appuie au milieu de la poitrine… je compte… un, deux, trois…', 'OK, je masse, j\'appuie fort… je continue.'],
  compress: ['D\'accord, j\'appuie fort avec une serviette.', 'J\'appuie, j\'appuie fort.'],
  towel: ['D\'accord, je prends des serviettes propres.'], warm: ['D\'accord, je {le} couvre.'], no_food: ['D\'accord, je ne lui donne rien.'],
  cut_power: ['D\'accord, je coupe.', 'OK, c\'est coupé.'], no_water: ['Ah… d\'accord, pas d\'eau.'], lid: ['D\'accord, je mets un couvercle… voilà.'],
  aerate: ['D\'accord, j\'ouvre les fenêtres.'], signal: ['D\'accord, j\'ai mis les feux de détresse.', 'Oui, je mets le triangle.'],
  stay_line: ['D\'accord, je reste en ligne.', 'Oui, je ne raccroche pas.'], help_coming: ['D\'accord… merci, faites vite.', 'Merci… ils arrivent quand ?', 'Merci beaucoup.'],
  open_access: ['D\'accord, je vais ouvrir.', 'OK, quelqu\'un va descendre les accueillir.'],
  calm_talk: ['D\'accord, je reste avec {le}.', 'Oui, je ne {le} laisse pas.'], no_go_water: ['D\'accord, je reste sur le bord.', 'OK, personne n\'y va.'],
  throw_float: ['D\'accord, je cherche quelque chose qui flotte.'], keep_eye: ['D\'accord, je ne le quitte pas des yeux.'],
  no_smoke: ['D\'accord.'], no_force: ['D\'accord, on attend.'],
  stay_still: ['D\'accord, je ne bouge pas.', 'Oui, je reste comme ça, je bouge pas.'], cool: ['D\'accord, je passe sous l\'eau froide.', 'OK, je fais couler de l\'eau fraîche dessus.'],
  hide: ['D\'accord… je bouge pas d\'ici.', 'Oui… j\'ai bloqué la porte.', 'D\'accord… je reste là, je bouge pas.'],
  silence: ['D\'accord… j\'ai coupé le son.', 'Oui… je parle tout bas.', 'D\'accord… je fais pas de bruit.'],
  no_confront: ['D\'accord, je fais rien.', 'Oui, oui, je bouge pas.', 'D\'accord, je les laisse.'],
};

// ------------------------------------------------------------------
// Gestes guidés (V3) : l'appelant fait le geste et dit qu'il le fait… ou il ne sait pas comment faire
// et demande des explications. Tant qu'on ne lui a pas expliqué, le geste n'est pas fait.
// ------------------------------------------------------------------
export const GESTES = {
  cpr: {
    howto: ['Un massage ? Mais je sais pas faire ! Comment je fais ?', 'J\'appuie où ? Je sais pas comment on fait, dites-moi !', 'Je… j\'ai jamais fait ça… je fais comment ?'],
    guide: /(milieu de la poitrine|centre de la poitrine|sternum|mains? l'une sur l'autre|talon de la main|bras tendus|enfonce\w*|appuyez (fort|bien)|comptez|compter|rythme|5 (a 6 )?cm|100|120|fort et vite|allonge\w* sur le dos|sur le dos)/,
    done: ['D\'accord… les mains au milieu de la poitrine, bras tendus… j\'appuie fort… un, deux, trois, quatre…', 'OK… comme ça… j\'appuie, je compte… un, deux, trois…'],
    progress: ['… vingt-huit, vingt-neuf, trente… Je continue ? Il ne se passe rien !', 'Je masse toujours… je commence à fatiguer… je continue ?', 'J\'appuie fort, je compte… ils arrivent quand ?'], repeat: 3,
  },
  pls: {
    howto: ['Sur le côté ? Mais je {le} tourne comment ?', 'La PLS… je sais plus comment on fait, vous pouvez m\'expliquer ?'],
    guide: /(bras|genou|jambe|main (sous|contre) (sa|la) joue|tirez|faites (le|la) rouler|tournez (le|la) vers vous|tete (en arriere|basculee)|bouche (vers le sol|ouverte)|sur le cote)/,
    done: ['D\'accord… le bras… la jambe pliée… je {le} tourne vers moi… voilà, {il} est sur le côté.'],
    progress: ['Voilà, {il} est sur le côté. {Il} respire toujours, je crois.', '{Il} est bien sur le côté… qu\'est-ce que je fais maintenant ?'],
  },
  compress: {
    howto: ['J\'appuie avec quoi ? Et où exactement ?', 'Comment je fais pour arrêter le sang ? J\'ai rien ici !'],
    guide: /(linge|serviette|tissu|torchon|t shirt|vetement|main|appuyez|fort|directement sur|plaie|ne relachez)/,
    done: ['D\'accord, je mets une serviette et j\'appuie fort dessus… voilà.'],
    progress: ['J\'appuie toujours… ça saigne un peu moins, je crois.', 'J\'appuie fort, la serviette est pleine de sang… je continue ?'],
  },
  breath_check: {
    howto: ['Comment je vois s\'il respire ? Je fais comment ?'],
    guide: /(joue|oreille|bouche|ventre|poitrine|souleve|regardez|ecoutez|sentez|souffle|10 secondes|dix secondes)/,
    done: ['D\'accord… je me penche… je regarde son ventre…'],
  },
  position: {
    howto: ['Je l\'installe comment ? Assis ou allongé ?'],
    guide: /(assis|assise|allong|sur le dos|demi|jambes|coussin|adoss|contre le mur)/,
    done: ['D\'accord, je l\'installe comme vous dites… voilà.'],
    progress: ['{Il} est installé{e}, {il} a l\'air un peu mieux comme ça.'],
  },
  cool: {
    howto: ['Sous l\'eau ? Combien de temps ? Chaude ou froide ?'],
    guide: /(froide|fraiche|tiede|minutes?|longtemps|robinet|douche|\d+)/,
    done: ['D\'accord, sous l\'eau fraîche… je laisse couler.'],
    progress: ['Ça coule toujours sous l\'eau fraîche, ça a l\'air de {le} soulager.'],
  },
  lid: {
    howto: ['Un couvercle ? Mais si je m\'approche ça brûle ! Je fais comment ?'],
    guide: /(couvercle|torchon|glissez|pose\w*|eteignez|coupez|plaque|gaz|ne soulevez pas)/,
    done: ['D\'accord… je coupe la plaque… je pose le couvercle… voilà, ça a l\'air de s\'étouffer.'],
  },
};
// L'appelant demande plus souvent comment faire s'il panique, s'il est âgé ou confus
const howtoChance = (c, a) => c.howtoChance ?? Math.min(0.8, ({ panique: 0.5, agee: 0.5, confus: 0.55, ado: 0.45, calme: 0.15 }[c.caller?.profile] ?? 0.3) + (a === 'cpr' ? 0.15 : 0));
// Nouvelle nouvelle du geste en cours (dite par l'appelant quelques secondes plus tard)
export function gestureProgress(c, a, n = 0) {
  const g = GESTES[a], st = c.gestures?.[a];
  if (!g?.progress || st?.state !== 'doing' || n >= (g.repeat || 1)) return null;
  if (a === 'cpr' && !c.flags?.arret) return null;
  return stylize(cap(fill(g.progress[Math.min(n, g.progress.length - 1)] ?? pick(g.progress), c.v)), c.caller, c.stress);
}

// La question parle d'une chose que l'appelant connaît déjà (« il transpire ? » alors qu'il a dit « il est pâle et il transpire ») :
// on cherche les mots importants de la question dans ce qu'il sait, et il répond avec cette information.
const STOP = new Set(['est', 'elle', 'vous', 'votre', 'quelque', 'chose', 'maintenant', 'encore', 'toujours', 'personne', 'monsieur', 'madame', 'combien', 'comment', 'quand', 'pourquoi', 'quoi', 'avez', 'etes', 'sont', 'fait', 'faire', 'dire', 'pouvez', 'savez', 'cette', 'dans', 'avec', 'pour', 'plus', 'tout', 'tres', 'bien', 'alors', 'est-ce', 'quel', 'quelle']);
function factByWords(text, c) {
  const words = norm(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !STOP.has(w)).map((w) => w.slice(0, 6));
  if (!words.length) return null;
  let best = null;
  for (const [key, raw] of Object.entries(c.tpl.facts || {})) {
    let v = raw;
    try { if (typeof v === 'function') v = v(c); } catch { continue; }
    if (Array.isArray(v)) v = v[0];
    if (typeof v !== 'string') continue;
    const f = norm(fill(v, c.v));
    const score = words.filter((w) => f.includes(w)).length;
    if (score && (!best || score > best.score)) best = { key, score, val: fill(v, c.v) };
  }
  return best;
}
const CONTEXT_ALT = { pain: ['symptoms'], can_talk: ['safe'], gender: ['who'], suspect: ['conscious', 'evolution'], symptoms: ['pain'], history: ['treatment'], who: ['vname'], safe: ['evolution'], with: ['who'], health: ['conscious', 'evolution'] };
const DONT_KNOW = ['Je ne sais pas.', 'Je ne sais pas, je suis désolé.', 'Aucune idée.', 'Ça, je ne sais pas.'];

// La dictée vocale perd souvent les apostrophes (« qu est ce qui se passe », « c est où », « s il respire ») : on les remet.
export const elide = (s) => String(s).replace(/\b(qu|c|s|l|d|j|n|m|jusqu) (?=[aeiouyh])/g, "$1'").replace(/\bquest ce\b/g, "qu'est ce").replace(/\bquelqu un\b/g, "quelqu'un").replace(/\baujourd hui\b/g, "aujourd'hui");// Découpe en propositions et détecte les intentions
// Sujets trop larges : ils ne passent que si la question ne parle de rien de plus précis
const GENERIC_Q = new Set(['vehicles', 'color', 'hazards', 'signs', 'where', 'commune', 'number', 'what', 'health', 'road', 'building', 'access', 'since', 'evolution', 'with', 'danger', 'floor', 'inside', 'count']);
export function detectIntents(text) {
  // Découpage en propositions sur le texte d'origine (pour garder les "?")
  const pieces = String(text).split(/(?<=[.?!;])\s*|\s+(?=(?:et|mais|puis|ensuite)\s)/i).filter((p) => p && p.trim());
  const found = { advice: [], social: [], questions: [] };
  const add = (arr, id) => { if (!arr.includes(id)) arr.push(id); };
  for (const piece of pieces) {
    let cl = ' ' + elide(norm(piece)) + ' ';
    const isQuestion = /\?\s*$/.test(piece) || /(est ce que|est ce qu'|pouvez vous|vous pouvez|savez vous|vous savez|^\s*(qui|que|quoi|ou|quand|comment|combien|quel|quelle|quels|quelles)\b)/.test(cl);
    // conseils (formes négatives en tête de liste, elles "consomment" le texte)
    let advFound = false;
    if (!isQuestion || /(il faut|vous allez|je vais vous demander|essayez|pouvez vous (le|la|me) |vous pouvez (le|la) )/.test(cl)) {
      for (const [id, re] of ADVICE) if (re.test(cl)) { add(found.advice, id); advFound = true; cl = cl.replace(re, ' '); }
    }
    for (const [id, re] of SOCIAL) if (re.test(cl)) add(found.social, id);
    if (advFound && !isQuestion) continue;
    if (!isQuestion) { for (const [id, re] of QUESTIONS) if (re.test(cl)) { add(found.questions, id); cl = cl.replace(re, ' '); } continue; }
    // une question = un sujet : on garde le sujet précis (« la fumée est de quelle couleur ? » -> la fumée, pas le teint)
    const cands = [];
    for (const [id, re] of QUESTIONS) { const m = cl.match(re); if (m) cands.push({ id, len: m[0].trim().length, generic: GENERIC_Q.has(id) }); }
    const precise = cands.filter((x) => !x.generic), pool = precise.length ? precise : cands;
    const scale = pool.find((x) => x.id === 'painscale'); // « sur 10, vous avez mal comment ? » : c'est l'échelle qu'on demande
    if (pool.length) add(found.questions, (scale || pool.reduce((a, b) => (b.len > a.len ? b : a))).id);
  }
  // "breath_check" est aussi une question sur la respiration
  if (found.advice.includes('breath_check') && !found.questions.includes('breathing')) found.questions.push('breathing');
  // Rien reconnu dans une question : on tolère les fautes de frappe et de dictée (« concient », « respirr », « saigne t'il »)
  if (!found.questions.length && !found.advice.length && (/\?\s*$/.test(String(text)) || /^(est ce|il|elle|vous|quel|quelle|combien|ou|depuis)\b/.test(norm(text)))) {
    for (const k of fuzzyKeys(text)) add(found.questions, k);
  }
  return found;
}

// Mots-clés tolérants aux fautes : un mot à une lettre près (deux pour les mots longs) d'un mot-clé suffit.
const FUZZY = {
  conscious: ['conscient', 'consciente', 'inconscient', 'inconsciente', 'reveille', 'reveillee', 'repond', 'reagit', 'evanoui'],
  breathing: ['respire', 'respiration', 'respirer', 'souffle', 'essouffle'],
  bleeding: ['saigne', 'saignement', 'sang', 'hemorragie'],
  pain: ['douleur', 'blesse', 'blessee', 'blessure', 'blessures'],
  age: ['age', 'ages'], name: ['nom', 'prenom', 'appelez'], vname: ['victime'],
  where: ['adresse', 'endroit', 'situe', 'trouvez'], commune: ['commune', 'ville', 'village'], floor: ['etage', 'appartement'],
  access: ['digicode', 'interphone', 'portail'], callback: ['telephone', 'portable', 'rappeler', 'joindre'],
  history: ['antecedent', 'antecedents', 'medicament', 'medicaments', 'traitement', 'maladie', 'malade', 'diabetique', 'cardiaque'],
  since: ['depuis', 'longtemps'], count: ['victimes', 'blesses', 'personnes'], fire: ['flammes', 'incendie', 'brule', 'feu'],
  smoke: ['fumee', 'fumees'], weapon: ['arme', 'armes', 'couteau', 'pistolet', 'fusil'], trapped: ['coince', 'coincee', 'incarcere', 'bloque'],
  vehicles: ['voiture', 'voitures', 'vehicule', 'vehicules'], symptoms: ['fievre', 'vomit', 'vomi', 'nausee', 'vertige'],
  alcohol: ['alcool', 'drogue', 'bourre', 'ivre'], evolution: ['maintenant', 'evolue', 'aggrave'], what: ['passe', 'arrive', 'urgence', 'probleme'],
};
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function fuzzyKeys(text) {
  const words = norm(text).split(/[^a-z']+/).map((w) => w.replace(/^[a-z]'/, '')).filter((w) => w.length >= 3);
  const out = [];
  for (const [key, list] of Object.entries(FUZZY)) {
    if (words.some((w) => list.some((k) => w === k || (w.length >= 5 && k.length >= 5 && lev(w, k) <= (k.length >= 8 ? 2 : 1))))) out.push(key);
  }
  return out.slice(0, 2);
}

// ------------------------------------------------------------------
// 2. Localisation : réponses selon le mode de l'appelant
// ------------------------------------------------------------------
// Nom de voie tel qu'on le prononce : « RD 5 dite "Route de Maillane" » -> « la RD 5, la Route de Maillane »
const voieArt = (voie) => {
  const m = String(voie).match(/^(.*?)\s+dite?\s+["«“]?([^"»”]+)["»”]?$/i);
  return m ? `${m[1]}, ${m[2]}` : voie;
};

function locAnswer(key, c) {
  const L = c.loc, m = c.locMode, d = c.locDetails;
  const comSaid = m === 'wrongcommune' && !c.flags.communeCorrected ? c.wrongCommune : L.commune;
  const hasNum = !!L.numero;
  const st = (c.locStage[key] = (c.locStage[key] || 0) + 1);
  const addrFull = hasNum ? `au ${L.numero} ${voieArt(L.voie)}` : `${voieArt(L.voie)}`;
  switch (key) {
    case 'where':
      if (m === 'full' || m === 'wrongcommune') return d.etab ? `Je suis ${aLe(d.etab)}, ${addrFull}, à ${comSaid}.` : pick([`Je suis ${addrFull}, à ${comSaid}.`, `C'est ${addrFull}, à ${comSaid}.`]);
      if (m === 'partial') {
        if (st === 1) return hasNum ? `C'est ${voieArt(L.voie)}, à côté de ${d.landmark}.` : `${voieArt(L.voie)}, près de ${d.landmark}.`;
        c.flags.saidCommune = true;
        return `${addrFull}, à ${L.commune}.`;
      }
      if (m === 'unknown') {
        if (st === 1) return `Je ne sais pas, je ne suis pas d'ici… je suis chez ${d.friend}, je ne connais pas l'adresse.`;
        if (st === 2) return `Je vois ${d.landmark}… et on est à ${L.commune}, je crois.`;
        return `Attendez… il y a une plaque : ${voieArt(L.voie)}.`;
      }
      if (m === 'road') {
        if (st === 1) return 'Je suis sur la route, juste après un rond-point, je ne sais pas trop où exactement.';
        if (st === 2) return `On venait de ${d.provenance}, on allait vers ${d.direction}.`;
        return `Je crois que c'est ${voieArt(L.voie)}, sur la commune de ${L.commune}.`;
      }
      if (m === 'isolated') {
        if (st === 1) return 'On est dans un coin perdu, au bout d\'un chemin de terre, il n\'y a pas de numéro.';
        return `C'est vers ${voieArt(L.voie)}, sur ${L.commune}. Je peux vous lire la position sur mon téléphone si vous voulez.`;
      }
      return `${addrFull}, à ${L.commune}.`;
    case 'commune':
      if (m === 'wrongcommune' && !c.flags.communeCorrected) {
        if (c.locStage.commune >= 2) { c.flags.communeCorrected = true; return `Ah non, pardon ! On est à ${L.commune}, pas à ${c.wrongCommune}, je confonds toujours.`; }
        return `À ${c.wrongCommune}.`;
      }
      if (m === 'road') return `On est sur ${L.commune}, je pense, on a passé le panneau il y a peu.`;
      if (m === 'unknown') return `On est à ${L.commune}, je crois.`;
      return `À ${L.commune}.`;
    case 'cp':
      if (m === 'wrongcommune' && !c.flags.communeCorrected) { c.flags.communeCorrected = true; return `Le code postal… ${L.cp}. Ah mais attendez, je me suis trompé, c'est à ${L.commune}, pas à ${c.wrongCommune} !`; }
      if (m === 'road' || m === 'unknown' || m === 'isolated') return pick(['Le code postal ? Je ne sais pas du tout.', 'Aucune idée, je ne suis pas d\'ici.']);
      return `C'est le ${L.cp}.`;
    case 'number':
      if (!hasNum) return m === 'road' ? 'Il n\'y a pas de numéro, on est en pleine route.' : 'Il n\'y a pas de numéro ici.';
      if (m === 'unknown') return `Attendez, je regarde sur la boîte aux lettres… c'est le ${L.numero}.`;
      return `Le ${L.numero}.`;
    case 'street':
      if (m === 'road') return st === 1 && c.locStage.signs < 2 ? `Je ne sais pas comment elle s'appelle… attendez… il y a un panneau : ${voieArt(L.voie)}.` : `C'est ${voieArt(L.voie)}.`;
      if (m === 'unknown') return `Je vois une plaque de rue… ${voieArt(L.voie)}.`;
      return `${voieArt(L.voie)}.`;
    case 'signs':
      if (m === 'road') {
        const n = c.locStage.signs;
        if (n === 1) return `Il y a un panneau qui indique la direction de ${d.direction}.`;
        if (n === 2) return `Il y a un petit panneau bleu… c'est marqué « ${voieArt(L.voie)} ».`;
        return `Il y a des champs, des platanes, et le rond-point derrière moi.`;
      }
      if (m === 'unknown') return c.locStage.signs === 1 ? `Il y a ${d.landmark} juste en face.` : `Il y a une plaque au coin : ${voieArt(L.voie)}.`;
      if (m === 'isolated') return 'Il y a des vignes et un grand mas blanc, c\'est tout.';
      return `On est près de ${d.landmark}.`;
    case 'road':
      if (m === 'road' || m === 'isolated') return `On venait de ${d.provenance} et on allait en direction de ${d.direction}.`;
      return 'Je ne suis pas sur une route, je suis en ville.';
    case 'floor':
      if (d.kind === 'logement') return `${d.floor === 0 ? 'Au rez-de-chaussée' : `Au ${d.floor}${d.floor === 1 ? 'er' : 'e'} étage`}, appartement ${d.apt}${d.bat ? `, bâtiment ${d.bat}` : ''}.`;
      if (d.kind === 'maison') return 'C\'est une maison, au rez-de-chaussée.';
      if (d.kind === 'erp') return 'Au rez-de-chaussée, à l\'arrière du bâtiment.';
      return 'On est dehors.';
    case 'access':
      if (d.kind === 'logement') return `Il y a un digicode, c'est le ${d.code}. Et l'interphone est au nom de ${d.interphone}.`;
      if (d.kind === 'maison') return d.gate ? `Il y a un portail, ${d.gate}.` : 'Le portail est ouvert, vous pouvez entrer.';
      if (d.kind === 'erp') return 'L\'entrée principale est ouverte, je vous attendrai devant.';
      return 'On peut accéder sans problème par la route.';
    case 'building':
      if (d.kind === 'logement') return `C'est un immeuble de ${d.floors} étages.`;
      if (d.kind === 'maison') return 'Une maison individuelle.';
      if (d.kind === 'erp') return `C'est ${d.etab}.`;
      return 'Il n\'y a pas de bâtiment, on est dehors.';
    case 'gps':
      if (m === 'isolated' || m === 'road' || m === 'unknown') {
        c.flags.gpsGiven = true;
        return `Attendez… sur mon téléphone, ça me marque ${L.lat.toFixed(5)}, ${L.lon.toFixed(5)}.`;
      }
      return 'Je ne sais pas faire ça, mais je vous ai donné l\'adresse.';
    default: return null;
  }
}

const LOC_KEYS = new Set(['where', 'commune', 'cp', 'number', 'street', 'signs', 'road', 'floor', 'access', 'building', 'gps']);

// Vérification d'une adresse relue par l'opérateur ("c'est bien le 12 rue… ?")
function checkReadback(text, c) {
  const t = norm(text), L = c.loc;
  const voieWords = norm(L.voie).split(' ').filter((w) => w.length > 3 && !['rue', 'avenue', 'route', 'chemin', 'boulevard', 'place', 'impasse', 'allee', 'dite'].includes(w));
  const mentionsVoie = voieWords.some((w) => t.includes(w));
  const communes = c.knownCommunes || [];
  const comMentioned = communes.find((n) => t.includes(norm(n)));
  const nums = (t.match(/\b\d{1,4}\b/g) || []).filter((n) => n.length < 5);
  if (!mentionsVoie && !comMentioned) return null;
  if (!/(c'est bien|vous confirmez|je confirme|je repete|donc|c'est ca|c'est exact|exact|correct|si je resume|\?)/.test(t) && !/\?\s*$/.test(text)) return null;
  const errs = [];
  if (L.numero && nums.length && !nums.includes(String(L.numero).replace(/\D/g, ''))) errs.push(`Non, c'est le ${L.numero}, pas le ${nums[0]}.`);
  if (comMentioned && norm(comMentioned) !== norm(L.commune)) {
    if (c.locMode === 'wrongcommune' && !c.flags.communeCorrected && norm(comMentioned) === norm(c.wrongCommune)) {
      if (chance(0.5)) { c.flags.communeCorrected = true; errs.push(`Attendez, non, ce n'est pas ${c.wrongCommune}, c'est ${L.commune} ! Pardon.`); }
    } else errs.push(`Non, c'est à ${L.commune}.`);
  }
  c.flags.addressConfirmed = errs.length === 0;
  return errs.length ? errs.join(' ') : pick(['Oui, c\'est ça.', 'Oui, exactement.', 'C\'est bien ça, oui.']);
}

// ------------------------------------------------------------------
// 3. Génération de la réponse
// ------------------------------------------------------------------
const PANIC = ['Venez vite, je vous en supplie !', 'Je… je sais pas, envoyez quelqu\'un !', 'Faites quelque chose, vite !', 'Je panique, je sais plus…'];

function factValue(key, c) {
  const facts = c.tpl.facts || {};
  let val = facts[key];
  if (val == null) for (const a of ALIASES[key] || []) if (facts[a] != null) { val = facts[a]; break; }
  if (val == null) {
    // faits génériques
    if (key === 'callback') { c.flags.callbackGiven = true; return `C'est le ${c.caller.phone}.`; }
    if (key === 'name') return `${c.caller.prenom} ${c.caller.nom}.`;
    if (key === 'vname') return c.v.victimeNom ? `${c.v.il === 'elle' ? 'Elle' : 'Il'} s'appelle ${c.v.victimeNom}.` : 'Je ne connais pas son nom.';
    if (key === 'who') return c.v.victime ? `C'est ${c.v.victime}.` : 'Je ne sais pas, je ne connais pas la personne.';
    if (key === 'safe' || key === 'can_talk') return 'Oui, je suis en sécurité.';
    if (key === 'gender') return c.v.il === 'elle' ? 'C\'est une femme.' : c.v.il === 'il' ? 'C\'est un homme.' : null;
    if (key === 'color') return pick(['{Il} est un peu pâle, je crois.', 'Je ne sais pas… {il} a l\'air un peu pâle.']);
    if (key === 'evolution') return 'C\'est pareil, ça ne change pas.';
    if (key === 'painscale') return painScale(c);
    return null;
  }
  if (typeof val === 'function') val = val(c);
  if (Array.isArray(val)) {
    const last = c.lastVariant[key];
    const options = val.length > 1 ? val.filter((x) => x !== last) : val;
    val = pick(options);
    c.lastVariant[key] = val;
  }
  return val;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// « Sur une échelle de 0 à 10, la douleur ? » : un chiffre cohérent avec ce qu'on sait de la victime (toujours le même pour l'appel)
const txt = (c, k) => { const v = (c.tpl.facts || {})[k]; try { const x = typeof v === 'function' ? v(c) : v; return norm(fill(String(Array.isArray(x) ? x[0] : x ?? ''), c.v)); } catch { return ''; } };
export function painScale(c) {
  const other = !!(c.v?.victime || c.v?.il); // la victime n'est pas l'appelant : il lui demande
  if (/inconscient|ne repond (pas|plus)|ne reagit|respire (pas|plus)|arret/.test(txt(c, 'conscious') + ' ' + txt(c, 'breathing')) || c.flags?.arret) return '{Il} ne peut pas me répondre, {il} ne réagit pas !';
  const p = txt(c, 'pain') + ' ' + txt(c, 'symptoms');
  if (!p.trim() && !c.tpl.facts?.count && /incendie|operations/i.test(norm(c.tpl.domaine || ''))) return 'Personne n\'a mal, il n\'y a pas de blessé.';
  if (c.v.painScore == null) {
    const [lo, hi] = /pas (de )?mal|aucune douleur|ne se plaint (pas|de rien)|rien du tout|pas de douleur|pas blesse/.test(p) ? [0, 2]
      : /tres mal|horrible|insupportable|atroce|hurle|crie|serre|ecrase|enorme|terrible|fracture|casse|brule|deforme/.test(p) ? [8, 10] : [5, 7];
    c.v.painScore = lo + Math.floor(Math.random() * (hi - lo + 1));
  }
  const n = c.v.painScore;
  const how = n >= 8 ? pick(['c\'est vraiment très fort', 'c\'est insupportable']) : n >= 5 ? pick(['ça fait bien mal', 'c\'est assez fort']) : pick(['ça va à peu près', 'c\'est supportable']);
  return other ? pick([`Attendez, je {le} lui demande… {il} dit ${n} sur 10.`, `{Il} dit ${n}… ${how}.`, `${n} sur 10, {il} me dit, ${how}.`])
    : pick([`Je dirais ${n} sur 10… ${how}.`, `${n}. ${cap(how)}.`, `Je dirais ${n}.`]);
}

// ------------------------------------------------------------------
// Cohérence (V3) : si l'appelant a déjà dit qui est la victime (« mon mari », « ma fille »…),
// il ne peut plus répondre ensuite « je ne connais pas la personne ».
// ------------------------------------------------------------------
const REL_RE = /\b(mon|ma) (mari|femme|épouse|epouse|compagne|compagnon|conjoint|conjointe|père|pere|mère|mere|papa|maman|fils|fille|bébé|bebe|enfant|petit|petite|frère|frere|sœur|soeur|grand-père|grand-mère|grand père|grand mère|papi|papy|mamie|oncle|tante|neveu|nièce|niece|cousin|cousine|copain|copine|ami|amie|voisin|voisine|collègue|collegue|patron|patronne|beau-père|belle-mère|locataire|résident|résidente|patient|patiente)\b/i;
const FEM = /^(femme|épouse|epouse|compagne|conjointe|mère|mere|maman|fille|petite|sœur|soeur|grand-mère|grand mère|mamie|tante|nièce|niece|cousine|copine|amie|voisine|patronne|belle-mère|résidente|patiente)$/i;
const FAMILY = /^(mari|femme|épouse|epouse|compagne|compagnon|conjoint|conjointe|père|pere|mère|mere|papa|maman|fils|fille|bébé|bebe|enfant|petit|petite|frère|frere|sœur|soeur|grand|papi|papy|mamie|oncle|tante|neveu|nièce|niece|cousin|cousine|beau|belle)/i;
export function relationOf(c) {
  if (c.v?.relation) return c.v.relation;
  const said = (c.transcript || []).filter((m) => m.who === 'caller').map((m) => m.text);
  for (const s of said) {
    const m = s.match(REL_RE);
    if (m) { const word = m[2].toLowerCase(); return (c.v.relation = { text: `${m[1].toLowerCase()} ${word}`, word, fem: FEM.test(word), family: FAMILY.test(word) }); }
  }
  return null;
}
const DONT_KNOW_VICTIM = /(connais pas|ne sais pas qui|aucune idée de qui|jamais vu)/i;
function coherent(key, val, c) {
  if (!DONT_KNOW_VICTIM.test(val)) return val;
  const r = relationOf(c);
  if (!r) return val;
  const Il = r.fem ? 'Elle' : 'Il', il = r.fem ? 'elle' : 'il';
  if (key === 'who') return `C'est ${r.text}.`;
  if (key === 'vname') {
    c.v.victimeNom ||= r.family ? `${randomName(r.fem ? 'f' : 'm').split(' ')[0]} ${c.caller.nom}` : randomName(r.fem ? 'f' : 'm');
    return `${Il} s'appelle ${c.v.victimeNom}.`;
  }
  if (key === 'history') return r.family ? pick([`${Il} n'a pas de gros problème de santé… un peu de tension, c'est tout.`, `Non, rien de particulier, ${il} n'est pas malade d'habitude.`, `${Il} prend juste un traitement pour la tension.`])
    : `Je ne sais pas trop, c'est ${r.text}… je crois qu'${il} n'a rien de particulier.`;
  return `C'est ${r.text}, je vous l'ai dit !`;
}

export function answer(c, text) {
  const intents = detectIntents(text);
  const parts = [];
  const revealedNow = [];
  c.turns++;
  c.lastOperatorAt = Date.now();
  const firstTurn = c.turns === 1;
  // Agacement : monte quand on lui fait répéter / qu'on ne se comprend pas, redescend doucement sinon
  const annoyBefore = c.annoyance || 0;
  c.annoyance = Math.max(0, annoyBefore - 6);
  const stressBefore = c.stress;
  const emotion = {};

  // Interruption pendant que l'appelant parle
  if (c.speaking && chance(0.5)) { c.counters.interruptions = (c.counters.interruptions || 0) + 1; parts.push(pick(['Oui ? Pardon…', 'Oui, oui, je vous écoute.', 'Pardon, allez-y.'])); }

  // Malentendant (personne âgée)
  if (c.caller.profile === 'agee' && (c.counters.hearing || 0) < 2 && chance(0.07) && c.lastWasHearing !== true && intents.questions.length) {
    c.counters.hearing = (c.counters.hearing || 0) + 1;
    c.lastWasHearing = true;
    return { text: stylize('Comment ? Je n\'entends pas bien, parlez plus fort s\'il vous plaît.', c.caller, c.stress), intents, revealedNow };
  }
  c.lastWasHearing = false;

  // Social
  if (intents.social.includes('reassure')) {
    c.stress = clamp(c.stress - (c.caller.profile === 'panique' ? 14 : 20), 5, 100);
    c.flags.reassured = true; c.counters.reassure++;
    if (!intents.questions.length && !intents.advice.length) parts.push(pick(c.stress > 60 ? ['D\'accord… d\'accord… j\'essaie.', 'Oui… pardon… j\'essaie de me calmer.'] : ['D\'accord.', 'Oui, ça va, je suis calme.', 'Merci.']));
  }
  if (intents.social.includes('greet')) c.counters.greet++;
  if (intents.social.includes('hold') && !intents.questions.length) parts.push(pick(['D\'accord, j\'attends.', 'Oui… faites vite.']));
  if (intents.social.includes('repeat') && c.lastCallerText) {
    c.annoyance = Math.min(100, c.annoyance + 15);
    if (c.annoyance > 40) emotion.annoyed = true;
    return { text: c.lastCallerText, intents, revealedNow, repeat: true, emotion };
  }
  if (intents.social.includes('end')) { c.flags.byeSaid = true; parts.push(pick(['D\'accord, merci beaucoup.', 'Merci, au revoir.', 'Merci… faites vite s\'il vous plaît.'])); }

  // Conseils de l'opérateur
  const acks = [], gestures = [], howLines = []; // howLines : « comment je fais ? », « voilà, je le fais » (jamais résumés)
  c.gestures ||= {};
  const said = ' ' + elide(norm(text)) + ' ';
  // le geste est vraiment fait : l'événement en attente est résolu, le massage a commencé…
  const doGesture = (a) => {
    for (const ev of c.activeEvents) if (!ev.handled && ev.need?.includes(a)) { ev.handled = true; ev.handledAt = Date.now(); c.stress = clamp(c.stress - 10, 5, 100); }
    if (a === 'cpr' && c.flags.arret) c.flags.cprStarted = true;
  };
  // il avait demandé comment faire : on lui explique -> il le fait et le dit
  for (const [a, st] of Object.entries(c.gestures)) {
    if (st.state !== 'asking') continue;
    if (GESTES[a].guide.test(said)) { st.state = 'doing'; st.at = Date.now(); doGesture(a); gestures.push(a); howLines.push(fill(pick(GESTES[a].done), c.v)); c.counters.guided = (c.counters.guided || 0) + 1; }
    else if (intents.advice.includes(a)) howLines.push(pick(['Mais comment ? Expliquez-moi, je sais pas faire !', 'Oui mais je fais comment ? Dites-moi étape par étape !']));
  }
  for (const a of intents.advice) {
    if (a === 'compress' && (intents.advice.includes('cpr') || c.gestures.cpr)) continue; // « appuyez fort » pendant le massage : ce n'est pas une compression de plaie
    const already = c.advice.has(a);
    c.advice.add(a);
    for (const eq of ADVICE_EQUIV[a] || []) c.advice.add(eq);
    c.adviceTimes[a] ||= Date.now();
    if (c.gestures[a]) { if (c.gestures[a].state === 'doing' && chance(0.3)) acks.push(pick(['Oui, c\'est ce que je fais.', 'Je le fais, je le fais !'])); continue; }
    if (GESTES[a]) {
      // il ne sait pas faire (sauf si on vient de lui expliquer en détail dans la même phrase)
      if (!GESTES[a].guide.test(said.replace(ADVICE.find(([id]) => id === a)[1], ' ')) && chance(howtoChance(c, a))) { c.gestures[a] = { state: 'asking', at: Date.now() }; howLines.push(fill(pick(GESTES[a].howto), c.v)); c.stress = clamp(c.stress + 5, 0, 100); continue; }
      c.gestures[a] = { state: 'doing', at: Date.now() }; gestures.push(a);
    }
    doGesture(a);
    if (!already || chance(0.3)) acks.push(fill(pick(ADVICE_ACK[a] || ['D\'accord.']), c.v));
    if (['help_coming', 'stay_line', 'calm_talk'].includes(a)) c.stress = clamp(c.stress - 8, 5, 100);
  }
  // plusieurs consignes d'un coup : réponse naturelle et courte
  if (acks.length > 2) parts.push(pick(['D\'accord, je fais tout ça.', 'OK… d\'accord, je m\'en occupe.', 'Oui, oui, d\'accord, je fais ce que vous dites.']));
  else parts.push(...acks);
  parts.push(...howLines);

  // Relecture d'adresse
  const rb = checkReadback(text, c);
  if (rb) parts.push(rb);

  // Questions
  const qs = intents.questions.slice(0, 3);
  for (let key of qs) {
    c.asked[key] = (c.asked[key] || 0) + 1;
    // panique : l'information ne sort pas tant que l'appelant n'est pas rassuré
    if (c.stress > 82 && !c.flags.reassured && !c.revealed.has(key) && chance(0.35) && !(c.panicKeys ||= new Set()).has(key)) { c.panicKeys.add(key); parts.push(pick(PANIC)); c.counters.panicBlocks++; continue; }
    // confusion : premier essai raté
    if (c.caller.profile === 'confus' && c.asked[key] === 1 && !LOC_KEYS.has(key) && chance(0.12)) { parts.push(pick(['Je… je ne sais plus… attendez…', 'Euh… pardon, vous pouvez répéter la question ?'])); continue; }
    let val = LOC_KEYS.has(key) ? locAnswer(key, c) : factValue(key, c);
    // même question, autre sens selon la situation (« il est comment ? » = son état, pas son signalement)
    if (val == null) { const hit = factByWords(text, c); if (hit) { val = hit.val; key = hit.key; } }
    if (val == null) for (const alt of CONTEXT_ALT[key] || []) { val = factValue(alt, c); if (val != null) { key = alt; break; } }
    if (val == null) { parts.push(pick(DONT_KNOW)); continue; }
    val = coherent(key, fill(val, c.v), c);
    c.askedAt ||= {};
    const recentAsk = !LOC_KEYS.has(key) && Date.now() - (c.askedAt[key] || 0) < 90000;
    c.askedAt[key] = Date.now();
    const again = c.revealed.has(key) && (c.lastAnswer[key] === val || recentAsk);
    const base = val;
    if (again) {
      c.counters.repeats++; c.stress = clamp(c.stress + 4, 0, 100);
      c.annoyance = Math.min(100, c.annoyance + 30); emotion.annoyed = true;
      const lower = val.charAt(0).toLowerCase() + val.slice(1);
      val = c.annoyance > 60 || c.stress > 55 ? pick(['Je vous l\'ai déjà dit ! ', 'Mais je vous l\'ai déjà dit ! ', 'Je viens de vous le dire ! ', 'Encore ? ']) + val
        : pick(['Comme je vous disais, ', 'Je vous ai dit, ', 'Oui, alors, ']) + lower;
    }
    c.lastAnswer[key] = base; // on compare toujours à l'information brute (sinon la 3e répétition passait inaperçue)
    if (!c.revealed.has(key)) { c.revealed.add(key); revealedNow.push(key); }
    parts.push(val);
  }

  // Rien de compris
  if (!parts.length) {
    const t = norm(text);
    const question = /\?\s*$/.test(text) || /^(est ce|qui|que|quoi|ou|quand|comment|combien|quel|quelle|pourquoi|vous (pouvez|savez|avez|etes)|il (y a|est|a)|elle (est|a))\b/.test(t);
    if (/^(oui|ok|d'accord|daccord|hum|euh|tres bien|bien|entendu|parfait|bon|je note|c'est note|note)\b/.test(t)) parts.push(pick(c.stress > 60 ? ['Alors ? Vous envoyez quelqu\'un ?', 'Qu\'est-ce que je fais ?'] : ['Oui ?', 'Oui.', 'D\'accord.']));
    else if (!question) {
      // une phrase de l'opérateur qui n'est pas une question (« je vais vous poser des questions », « je regarde ») : on acquiesce
      parts.push(pick(c.stress > 70 ? ['Oui… oui… faites vite.', 'D\'accord… vite, s\'il vous plaît.'] : ['Oui.', 'D\'accord.', 'Oui, allez-y.', 'Hm hm.']));
    } else {
      // vraie question hors de ce que l'appelant sait : il répond qu'il ne sait pas (au lieu de « je ne comprends pas »)
      c.counters.misunderstood++;
      c.annoyance = Math.min(100, c.annoyance + 6);
      parts.push(pick(c.stress > 70 ? ['Je sais pas… je sais pas ! Envoyez quelqu\'un !', 'J\'en sais rien, venez vite !'] : ['Je ne sais pas trop.', 'Je ne sais pas, je ne pourrais pas vous dire.', 'Ça, je ne sais pas.', 'Je ne vois pas. C\'est-à-dire ?']));
    }
  }

  // Appelant calme : donne parfois spontanément une information utile non encore dite
  if (c.caller.profile === 'calme' && !qs.length && !intents.advice.length && chance(0.25) && parts.length < 3) {
    const k = (c.tpl.key || []).find((x) => !c.revealed.has(x) && !LOC_KEYS.has(x) && x !== 'callback');
    const v = k && factValue(k, c);
    if (v) { const said = fill(v, c.v); parts.push(said); c.lastAnswer[k] = said; c.revealed.add(k); revealedNow.push(k); }
  }

  // Le stress monte avec le temps si rien n'avance
  if (!intents.advice.length && !intents.social.includes('reassure')) c.stress = clamp(c.stress + 2, 0, 100);

  const out = stylize(parts.map((p) => cap(p.trim())).join(' '), c.caller, c.stress, { annoyed: !!emotion.annoyed });
  c.lastCallerText = out;
  // soulagement : on vient de le rassurer / de lui annoncer les secours alors qu'il était tendu
  if (!emotion.annoyed && stressBefore > 50 && c.stress <= stressBefore - 8) emotion.relieved = true;
  if (intents.social.includes('reassure')) c.annoyance = Math.max(0, c.annoyance - 10);
  return { text: out, intents, revealedNow, firstTurn, emotion, gestures };
}

// Réplique spontanée (événement dynamique, silence…)
export function spontaneous(c, raw) {
  const t = stylize(cap(fill(raw, c.v)), c.caller, c.stress);
  c.lastCallerText = t;
  return t;
}

export function introLine(c) {
  let intro = c.tpl.intro;
  if (typeof intro === 'function') intro = intro(c);
  return stylize(cap(fill(pick(intro), c.v)), c.caller, c.stress);
}

// Résumé textuel de la situation pour l'IA locale (Ollama)
export function knowledgeFor(c) {
  const lines = [];
  for (const k of Object.keys(c.tpl.facts || {})) {
    let v = c.tpl.facts[k];
    if (typeof v === 'function') v = v(c);
    if (Array.isArray(v)) v = v[0];
    lines.push(`- ${FACT_LABELS[k] || k} : ${fill(v, c.v)}`);
  }
  return lines.join('\n');
}
