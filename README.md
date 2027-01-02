# URGENCE 18 — Simulateur de régulation des secours

Simulation **fictive et pédagogique** d'un poste d'opérateur de centre de traitement de l'alerte (sapeurs-pompiers).
Ne jamais l'utiliser pour de vraies urgences : en cas d'urgence réelle, composez le **18** ou le **112**.

100 % gratuit : aucune clé, aucun abonnement, aucune API payante.

## Jouer en ligne / installer l'application (recommandé)

Le jeu est publié gratuitement sur GitHub Pages (l'adresse figure en haut de la page GitHub du projet, rubrique « About »).
Aucune installation de Node.js n'est nécessaire dans ce cas.

**Installer sur téléphone ou PC (PWA)** :
- Android / Chrome / Edge : ouvrez l'adresse, puis menu ⋮ → « Installer l'application » (ou ⚙ Paramètres du jeu → 📲 Installer l'application).
- iPhone / Safari : bouton Partager ⬆ → « Sur l'écran d'accueil ».

L'application installée s'ouvre en plein écran, fonctionne aussi sans connexion (avec le fond de carte simplifié et le répertoire d'adresses intégré), et le micro fonctionne directement (connexion sécurisée HTTPS).

**Mises à jour** : quand une nouvelle version est publiée, un bandeau « 🔄 Mise à jour disponible » apparaît en bas de l'écran. Un clic sur **Mettre à jour** suffit : rien à réinstaller, la progression (XP, succès, historique) est conservée sur l'appareil. Vous pouvez aussi forcer la vérification dans ⚙ Paramètres → « Rechercher une mise à jour ».

Note : en version en ligne, la progression est enregistrée dans le navigateur de chaque appareil (elle ne passe pas d'un appareil à l'autre).

## Version 3 « Ma ville » (application séparée)

Adresse : https://joshuacanu368-blip.github.io/urgence18/v3/ — elle s'installe comme une **application à part** (« URGENCE 18 V3 », icône avec la pastille jaune « V3 ») : elle ne remplace pas la v2 et ne partage pas sa progression (même compte, sauvegarde séparée).

- Au premier lancement, on choisit **sa ville** (n'importe où en France). Le jeu va chercher, une seule fois, avec des données publiques et gratuites :
  - les **vraies casernes de pompiers**, **commissariats** et **brigades de gendarmerie** autour (OpenStreetMap, service Overpass, avec Nominatim en secours si les serveurs sont saturés) ;
  - les **hôpitaux avec urgences** : le **SMUR part de l'hôpital**, les victimes y sont transportées ;
  - les **hélistations** des hôpitaux : l'**hélicoptère** est basé là (sinon au grand hôpital le plus proche) ;
  - les **communes** du secteur (geo.api.gouv.fr) et ~200 **adresses réelles** pour les appels (Base Adresse Nationale), en ville et à la campagne.
- La carte, les itinéraires, la recherche d'adresse et les missions se basent sur ce secteur. Les appels, victimes, engins et équipages restent fictifs.
- ⚙ Réglages → 📍 Ma ville → « Changer de ville » ; les engins achetés suivent dans la nouvelle ville.
- Code : dossier `v3/` (copie indépendante de la v2) ; secteur construit par `v3/js/region.js`, écran de choix `v3/js/citypicker.js`. Sauvegarde en ligne : table `u18_progress_v3` (`cloud/supabase-v3.sql`, à exécuter une fois dans Supabase).
## Lancer le jeu sur le PC (version locale)

1. Double-cliquez sur **`Lancer URGENCE 18.bat`**.
2. Le navigateur s'ouvre sur http://localhost:3018 (Edge ou Chrome conseillés pour le micro).
3. Pour arrêter : fermez la fenêtre noire.

Prérequis : Node.js 22.13 ou plus récent (déjà installé sur ce PC : v24).

### Micro
Le micro s'ouvre tout seul quand vous décrochez et reste ouvert : parlez normalement, chaque phrase est envoyée quand vous faites une pause.
Cliquez sur 🎙 (ou F2) pour **couper** le micro, recliquez pour le réactiver. Ce que dit l'appelant dans les haut-parleurs est filtré pour ne pas être pris pour vos paroles (un casque reste plus confortable).

### Jouer sur téléphone
1. Double-cliquez sur **`Lancer URGENCE 18 (telephone).bat`** sur le PC (acceptez le pare-feu Windows en « réseau privé » si demandé).
2. La fenêtre noire affiche une adresse du type `http://192.168.1.20:3018` : ouvrez-la sur le téléphone, connecté au même Wi-Fi.
3. L'écran s'organise en 4 onglets en bas : Appels (+ fiche), Appel (conversation, localisation), Carte / moyens, Radio.
4. Micro : depuis une adresse `http://192.168…`, les navigateurs de téléphone bloquent souvent le micro de la page (sécurité). Utilisez alors le **micro de dictée du clavier** du téléphone dans la zone de texte : le résultat est le même.

## Ce qui fonctionne (version 0.1)

| Domaine | État |
|---|---|
| Interface plein écran (téléphonie / fiche à gauche, conversation au centre, carte + moyens à droite, radio en bas) | ✅ |
| Appels entrants : sonnerie, clignotement, chrono d'attente, décrocher / attente / reprendre / raccrocher, appels multiples, appel perdu puis rappel | ✅ |
| 7 profils d'appelants (homme, femme, personne âgée, adolescent, paniqué, calme, confus) avec voix et réactions différentes | ✅ |
| Dialogue libre : ~60 types de questions et ~35 conseils reconnus, phrases reformulées ou incomplètes, mémoire par appel, stress, répétitions, interruptions, silences | ✅ (moteur intégré, hors ligne) |
| IA locale Ollama (facultative) pour reformuler les réponses de façon encore plus naturelle | ✅ si Ollama est installé |
| Micro → texte (reconnaissance vocale du navigateur), lecture vocale des réponses (voix Windows), repli clavier | ✅ |
| Localisation : extraction automatique de l'adresse dans la conversation, recherche API Adresse, résultats avec fiabilité, validation, marqueur, coordonnées dans la fiche | ✅ |
| Cas difficiles : adresse incomplète, appelant qui ne connaît pas l'adresse, sur une route (panneaux, direction), zone isolée (GPS), erreur de commune | ✅ |
| Fiche de traitement : identification, compléments, qualification 3 niveaux, gravité, 8 raccourcis actifs, proposition de moyens | ✅ |
| Carte : plan OSM, plan IGN, satellite IGN, fond hors ligne, casernes, véhicules animés sur de vrais itinéraires, secteurs, mesure de distance | ✅ |
| 9 casernes fictives + SMUR, 49 véhicules (VSAV, FPT, EPA, VSR, CCF, VL, VTU, VPL, SMUR), 10 statuts colorés | ✅ |
| Engagement, console radio automatique (départ, arrivée, reconnaissance, bilan, renfort, fin, transport, retour), acquittement | ✅ |
| 22 scénarios (SAP, incendies, opérations diverses) avec événements dynamiques | ✅ |
| Notation sur 20 (10 critères expliqués), erreurs, oublis, bonnes décisions | ✅ |
| Progression : XP, niveaux, 7 grades, 12 succès, 3 défis du jour, scénarios à débloquer, tableau de bord | ✅ |
| Sauvegarde SQLite locale (`data/urgence18.db`) | ✅ |
| Mode scénarisé et mode libre | ✅ |

## Ce qui reste à faire (prochaines étapes)

- **Whisper local** pour la reconnaissance vocale : aujourd'hui le micro utilise la reconnaissance intégrée au navigateur (gratuite, mais Edge/Chrome l'exécutent en ligne). Une version 100 % hors ligne avec whisper.cpp est prévue.
- **Piper** : le branchement existe (voir ci-dessous) mais les voix doivent être téléchargées et configurées.
- Plus de scénarios, scénarios en plusieurs appels, renforts multi-casernes.

## Options gratuites pour aller plus loin

### IA locale Ollama (conversations encore plus naturelles)
1. Installez Ollama : https://ollama.com (gratuit).
2. Dans un terminal : `ollama pull mistral` (ou `llama3.2`, `qwen2.5`…).
3. Relancez le jeu : l'indicateur **IA** passe au vert.
4. Pour l'utiliser depuis la version en ligne (github.io) sur le même PC, Ollama doit autoriser le site : définissez la variable d'environnement Windows `OLLAMA_ORIGINS` = `https://*.github.io` puis redémarrez Ollama.
Le moteur intégré décide toujours *quelles* informations l'appelant donne (pour une notation juste) ; Ollama ne fait que les reformuler, avec un garde-fou qui empêche d'inventer une adresse ou un chiffre.

### Voix Piper
Créez un fichier `config.local.json` à la racine :
```json
{ "piperPath": "C:\\piper\\piper.exe", "piperVoices": { "homme": "C:\\piper\\fr_FR-gilles-low.onnx", "femme": "C:\\piper\\fr_FR-siwis-medium.onnx" } }
```

## Architecture

```
urgence18/
├─ server/server.js      Serveur Node.js (sans dépendance) : fichiers, proxy API Adresse + OSRM avec cache, pont Ollama, Piper, sauvegardes
├─ server/db.js          SQLite intégré à Node (profil, missions, cache)
├─ server/tools/         Construction du répertoire d'adresses hors ligne (adresses réelles de la Base Adresse Nationale)
├─ .github/workflows/    Publication automatique sur GitHub Pages à chaque modification (numéro de version unique)
├─ public/               Le jeu complet (c'est ce dossier qui est publié en ligne)
│   ├─ sw.js             Service worker : installation, hors ligne, détection des mises à jour
│   ├─ manifest.webmanifest, icons/, version.json
│   ├─ data/adresses.json  153 adresses et routes réelles du secteur d'Arles (hors ligne / générateur)
│   └─ vendor/leaflet/   Bibliothèque de carte (incluse, plus besoin de npm install)
├─ public/js/
│   ├─ backend.js        Mode autonome : remplace le serveur dans le navigateur (version en ligne)
│   ├─ pwa.js            Installation et bandeau de mise à jour
│   ├─ dialogue.js       Compréhension des phrases, mémoire, stress, réponses
│   ├─ ai.js             Pont Ollama + garde-fous
│   ├─ voice.js          Micro et synthèse vocale
│   ├─ game.js           Appels, événements dynamiques, modes
│   ├─ fleet.js          Véhicules, itinéraires, radio, renforts
│   ├─ location.js       Extraction et recherche d'adresses
│   ├─ map.js            Carte Leaflet
│   ├─ ticket.js         Fiche de traitement
│   ├─ scoring.js        Notation sur 20
│   ├─ progress.js       XP, grades, succès, défis
│   └─ data/             Scénarios, casernes, qualification, profils
└─ tests/                Tests automatiques (`npm test`)
```

## Journal des modifications

- **2.6** : 11 nouvelles missions (enfant qui s'étouffe, convulsions, produit avalé, chute de vélo, enfant enfermé dans une voiture, feu de cheminée, feu de poubelle, odeur de gaz, nid de frelons, fuite d'eau, colis suspect) ; 51 variantes : le même type d'appel revient avec une autre histoire ; jamais deux fois d'affilée la même mission ni le même motif, même d'une partie à l'autre, et les missions pas vues depuis longtemps reviennent en priorité.
- **2.7** : hélicoptères du SMUR (bases de Nîmes et d'Avignon, en plus de Marseille) et nouvelles missions en lieu isolé (randonneur, VTT, cavalier, malaise dans un mas, sur une digue, dans les vignes) ; on peut rappeler le requérant (l'appel en cours est mis en attente) ; la géolocalisation peut parfois être fausse : les secours ne trouvent personne et demandent de rappeler pour avoir l'adresse exacte ; à l'arrivée, on entend la sirène (ou l'hélicoptère) au téléphone et l'appelant prévient que les secours sont là ; boutique d'achat d'unités retirée.
- **2.7.1** : l'ancienne et la nouvelle version peuvent être installées en même temps sur le téléphone (chacune a sa propre identité d'application).
- **2.7.2** : en cliquant sur un véhicule en déplacement sur la carte, une bulle affiche le temps avant son arrivée (mis à jour en direct) et la distance restante.
- **2.8** : comptes en ligne (préparés) : le jeu reste local et marche hors ligne, mais une fois le cloud gratuit Supabase branché (voir cloud/GUIDE-CLOUD.md), le même nom et le même mot de passe donnent le même compte et la même progression sur tous les appareils ; synchronisation automatique, fusion sans perte, Réglages → Compte → Mettre en ligne.
- **2.8.1** : comptes en ligne activés (projet Supabase gratuit « urgence18 ») : même nom + même mot de passe = même compte et même progression sur tous les appareils.
- **2.9.0** : bouton 🎁 Récompenses : roue de la garde (1 fois par jour), colis du chef, série 🔥 (1 jour de repos par semaine, médailles 7/30/100 jours), examens de grade (5 appels résolus entre deux essais) et diplômes à imprimer, médailles bronze/argent/or par type de mission, rapport du mois, carnet des 8 appels insolites (aussi dans Missions). Appels de saison (selon la vraie date, la carte change un peu), garde de nuit, missions spéciales toujours disponibles (carambolage géant, feu de forêt massif, crue).
- **2.10.0** : nouveaux comptes : inscription avec email + pseudo + mot de passe et code de vérification à 6 chiffres reçu par email ; connexion avec l'email OU le pseudo ; « Mot de passe oublié » avec code par email ; les anciens comptes ajoutent leur email (progression gardée). Script cloud/supabase-email.sql.
- **2.10.1** : téléphone : barre du haut sans chevauchement (saison et disposition masquées, flamme compacte) ; les mises à jour sont vérifiées et installées dès l'écran de connexion.
- **2.10.2** : message clair si l'email de vérification ne part pas ; on peut refaire l'inscription avec le même email et le même pseudo si le code n'est pas arrivé.
- **2.11.0** : plus besoin d'email : inscription avec pseudo + mot de passe (email facultatif), le jeu donne un **code de secours** à noter ; « Mot de passe oublié » = pseudo + code de secours (un nouveau code est alors donné) ; « Nouveau code de secours » dans Réglages → Compte ; les comptes déjà en ligne reçoivent leur code à la prochaine ouverture. Code gardé chiffré sur le serveur (`cloud/supabase-secours.sql`).
- **2.12.0** : les appelants comprennent beaucoup mieux (dictée sans apostrophes « qu est ce qui se passe », nouvelles tournures : « il a quoi », « c'est grave », « vous m'entendez », « il bouge », « ne bougez pas », « commencez le massage », « rincez à l'eau froide »…) ; la sirène n'est entendue au téléphone que quand l'engin est vraiment tout près (moins de 600 m sur la carte) ; l'alerte de caserne « Départ … » n'est plus couverte par la radio (un message à la fois), attend que l'appelant ait fini de parler et n'est plus jamais perdue.
- **2.12.1** : radio et haut-parleur de caserne : les noms d'engins sont vraiment épelés, une lettre à la fois avec une petite pause (« Vé. Èsse. A. Vé. 1 », « Vé. Té. U. »), le reste de la phrase est lu normalement.
- **2.13.0** : 117 nouvelles missions (33 types d'appels, 3 à 4 histoires chacun) : escalade, parapente / ULM, morsure de vipère, accident de chasse, manade de Camargue, personne emportée au large, accidents agricoles et en forêt, coup de chaleur, accident grave en campagne, feux de garage / camping-car / restaurant / hangar, allergie, brûlures, hémorragie, détresse respiratoire, chutes, piéton renversé, personne coincée, ouverture de porte, obstacles, inondations, animaux, danger électrique, disparition, arnaques, vol de véhicule, disputes, vandalisme. L'hélicoptère sort plus souvent : 35 nouvelles missions l'utilisent, ces missions reviennent 2,5 fois plus souvent, et sur une victime grave loin de l'hôpital l'équipe sur place peut demander l'Hélismur en renfort.
- **2.13.1** : l'hélicoptère sort aussi pour les débutants : morsure de vipère, coup de chaleur loin de tout et blessé dans une manade de Camargue passent en difficulté 1 (environ 1 appel sur 10 avec hélicoptère dès le premier grade aux postes 112 / 18, 1 sur 6 au 15).
- **2.14.0** : code administrateur (⚙ Réglages → 🔑 Code administrateur) : toutes les missions débloquées dès le début, et les examens de grade se passent à la suite sans appels à faire entre deux (il faut toujours les réussir, 6/8). Désactivable dans les réglages ; suit le compte en ligne sur tous les appareils.
- **2.14.1** : nouveau code administrateur (l'ancien ne marche plus).
- **2.15.0** : examens de grade refaits : 60 questions, 10 par examen, de plus en plus difficiles (surtout en secourisme : massage cardiaque, défibrillateur, étouffement, nourrisson, convulsions, garrot, PLS de la femme enceinte…). Aucune question n'est commune à deux examens ; seul un examen raté que l'on repasse peut reposer les mêmes. Les réponses sont mélangées à chaque fois et la difficulté s'affiche (★ sur 6).
- **2.16.0** : calendrier de présence (🎁 Récompenses) : un cadeau par jour de garde dès le 1er appel terminé (200 €, joker, pause café, tour de roue, renfort express, double XP sur 3 appels, colis du chef). Grands paliers : jour 7 insigne, jour 14 appel insolite + 500 €, jour 21 engin offert (VSAV, VL ou ambulance), tous les 30 jours 1 500 € + insigne du mois, titres « Fidèle au poste » (30), « Pilier du CTA » (60), hélicoptère offert + « Légende du 112 » (100), « Gardien du CTA » + diplôme (365). Un jour manqué ne remet rien à zéro. Titre affiché à côté du nom, bons cadeaux dans la boutique.
- **3.0.0 (V3 « Ma ville »)** : nouvelle application séparée à l'adresse /v3/ : choix de la ville, vraies casernes, police, gendarmerie, hôpitaux (SMUR) et hélistations d'OpenStreetMap, adresses réelles de la Base Adresse Nationale, carte centrée sur la ville, missions rendues valables partout en France, progression séparée de la v2, icône « V3 ».
- **3.0.1 (V3)** : bouton « 🎁 Récupérer mon cadeau du jour » dans Récompenses (le cadeau du calendrier se prend d'un clic) ; calendrier gardé lors de la synchronisation en ligne ; l'appelant ne se contredit plus (s'il a parlé de « mon mari », « ma fille »…, il ne dit plus qu'il ne connaît pas la victime) ; « comment s'appelle-t-il ? » bien compris.
- **3.1.0 (V3)** : **radio portative sur téléphone** (panneau Radio → « 📻 Téléphone », QR code, page `/app/radio/`, dossier `radio/`) : allumage avec chargement et sons, 8 canaux, volume, bouton PARLER, messages prêts sur les touches 1 à 9, renfort accordé ou refusé depuis la radio, bouton d'urgence. Téléphone connecté = la radio passe par lui ; déconnecté = elle revient sur l'ordinateur. Canaux visibles dans le jeu (onglet « Canaux » et barre de la radio), canal commun où les équipes discutent, et on peut leur parler (micro maintenu, F3 ou clavier) : elles répondent (position, bilan, délai, renfort…). Liaison gratuite par la diffusion temps réel de Supabase (code secret de 9 chiffres, rien n'est enregistré).
- **3.2.0 (V3)** : on se connecte d'abord, et la ville est gardée dans le compte (retrouvée sur tous les appareils). Radio : les équipes comprennent les questions, les ordres et les informations (`v3/js/radiobrain.js`) et répètent ce qu'elles ont compris ; « VSAV 1, partez » fait partir l'équipe tout de suite (vers l'intervention ouverte, l'adresse dite, ou en patrouille) ; sigles mal entendus corrigés ; VSAV lu avec toutes ses lettres ; téléphone connecté = plus aucun son radio ni annonce de caserne sur l'ordinateur ; les engins avancent même quand l'onglet du jeu est caché.
- **3.2.1 (V3)** : recherche d'adresse limitée au secteur (40 km autour de la ville, adresses du répertoire des appels en premier, résultats peu fiables écartés) : plus d'engins envoyés dans un autre département. Trajets : normaux jusqu'à 4 minutes, puis plus c'est loin plus l'engin va vite (10 minutes simulées au plus, jamais plus de 3 minutes d'attente réelle).
- **3.2.2 (V3)** : radio du téléphone, mode « relais talkie » (OK puis 2) : le téléphone posé contre un talkie réglé en VOX écoute en continu, envoie au jeu ce qui sort du talkie et lit les messages des équipes précédés d'un bip qui déclenche le VOX ; il ignore sa propre voix.
- **3.2.3 (V3)** : mode « relais talkie » retiré, la radio du téléphone redevient comme en 3.2.1 (à reprendre plus tard).
- **3.2.4 (V3)** : le serveur gratuit des comptes se mettait en pause après 7 jours sans visite (plus de connexion ni de création de compte sur un nouvel appareil) : un robot GitHub (`.github/workflows/garder-comptes-actifs.yml`) le réveille tous les 2 jours, pour la V2 et la V3. Message clair quand le serveur ne répond pas.
- **3.2.5 (V3) et 2.16.2 (V2)** : l'ancien serveur des comptes avait disparu (plus de connexion ni d'inscription sur un nouvel appareil). Nouveau projet Supabase gratuit `fllxjyommdwpqpvcowvl` installé avec `cloud/supabase-tout.sql` (mêmes tables et règles), V2, V3 et radio du téléphone branchées dessus ; les comptes en ligne sont à recréer.
- **3.2.6** : aux postes 15, 17 et 18, un appel qui n'est pas pour vous se transfère au bon centre (boutons « Transférer au… » ou en disant « je vous transfère aux pompiers »), noté sur 20 ; la fiche prend toute seule le type de la nature choisie (plus de choix pompiers / police / médical) ; l'appelant répond à « douleur de 0 à 10 » par un chiffre ; VSAV prononcé lettre par lettre « vé, èss, a, vé ».
- **3.2.7** : plusieurs appels pour le même événement (prise d'otages, feu d'immeuble, accident) : des témoins appellent en même temps, on les rattache à l'affaire (bouton « 🔗 Rattacher »), une seule fiche commune, noté sur 20 ; gestes guidés : l'appelant fait le geste et dit où il en est (« je masse toujours… je continue ? »), ou demande comment faire tant qu'on ne lui a pas expliqué ; menu Récompenses : liste de tous les diplômes obtenus, à réimprimer un par un ou tous d'un coup ; bouton « 🔄 Changer de poste » en haut pour revenir à l'écran du début.
- **3.3.0** : appli Android « URGENCE 18 Radio » (gratuite, page app/radio-android.html) : la même radio, avec le scan du QR code intégré, la voix et le micro du téléphone ; le QR code ouvre la radio dans l'appli si elle est installée, sinon propose de l'installer ; trois liaisons au choix dans « 📻 Téléphone » : 🌐 Internet (comme avant), 📶 Wi-Fi sans Internet (petit programme « Radio-sans-internet.cmd » à lancer sur l'ordinateur) et 🔵 Bluetooth (Chrome ou Edge, voix du téléphone) ; le bouton d'allumage de la radio s'affiche bien sur Android.
- **3.10.3** : appli Radio 1.3 : le bouton orange ouvre les Paramètres de façon fiable (appui court reconnu même si le doigt bouge un peu) ; si l'appli installée est trop ancienne, il l'explique et propose la mise à jour ; l'appli charge toujours la radio la plus récente du site (plus d'ancienne copie gardée en mémoire).
- **3.10.2** : appli Android Radio 1.2 : mises à jour directement dans l'appli (elle propose « Mettre à jour », télécharge et s'installe par-dessus, réglages gardés) ; Paramètres de l'appli sur un simple appui du bouton orange au-dessus de la radio (mises à jour automatiques, bip du micro coupé, écran allumé, vibrations, didacticiel, autorisations) ; le maintenir 1 seconde fait toujours l'appel d'urgence ; didacticiel de la radio (bouton par bouton) à la première ouverture, et visite des nouveautés après une mise à jour de l'appli.
- **3.10.1** : didacticiel et nouveautés adaptés au téléphone (le bon onglet s'ouvre tout seul à chaque étape, textes pour le téléphone) ; sur téléphone, l'aide, le didacticiel et les nouveautés sont dans les Réglages (⚙) ; vérifié sur téléphone : boutons Stop appels et Pause du jeu, historique radio et main courante, fiche qui se remplit toute seule.
- **3.10.0** : didacticiel complet (visite guidée de tout l'écran, pas à pas), proposé aux nouveaux comptes ; après chaque mise à jour, une petite visite des nouveautés est proposée ; on peut toujours passer, et relancer l'un ou l'autre depuis l'aide (❓).
- **3.9.0** : radio des interventions en direct : les équipages racontent ce qui se passe sur les canaux Inter (suspect en fuite, suspect appréhendé, périmètre bouclé, feu maîtrisé, point de situation…), avec parfois un bouton d'alerte (« agent en difficulté, besoin de renfort immédiat ») qui demande un vrai renfort à accorder ou refuser ; carte sur un 2e écran (bouton « 🖥 2e écran ») et, à la place de la carte, le tableau de toutes les unités (disponibles, engagées et sur quelle intervention, ce qu'elles font, caserne) ; la main courante et l'historique radio restent après avoir quitté le jeu ou après une mise à jour (bouton « 📜 Historique ») : l'historique radio peut être supprimé, la main courante non (elle s'efface seule au bout de 10 ans).
- **3.8.0** : graphismes 3D façon jeu vidéo (ciel dégradé avec soleil ou étoiles, reflets sur les carrosseries et les vitres, halo lumineux des gyrophares, flammes et fenêtres, couleurs plus vivantes, ombres plus nettes) et qualité qui baisse toute seule si l'appareil a du mal, pour rester fluide ; sur ordinateur, la fiche n'est plus remplie toute seule (seule l'adresse se remplit quand l'appelant la donne ou qu'on la valide sur la carte, et on peut aussi la taper soi-même) ; sur téléphone, tout se remplit comme avant ; à la radio, un « reçu » est compris (« OK, bien reçu »), et une information est notée sans inventer ; tous les sigles (engins, CTA, GIGN…) sont épelés lettre par lettre comme l'alphabet ; deux boutons en haut : « Stop appels » et « Pause du jeu » ; appli Android Radio 1.1 : plus de bip du téléphone quand le micro s'ouvre ou se ferme.
- **3.7.0** : engins, personnes et arbres 3D bien plus réalistes : cabines vitrées, roues à jantes, rampes lumineuses, bandes réfléchissantes, rideaux de coffres, inscriptions (SAPEURS-POMPIERS, SAMU, POLICE, GENDARMERIE), échelle à plans coulissants, hélicoptère détaillé ; portes arrière du VSAV et porte de l'hélico qui s'ouvrent ; personnages articulés (coudes, genoux, visages, casques, bandes fluo) avec de nouveaux gestes (radio, tablette, sac, brancard) ; sacs, oxygène, défibrillateur, tablette, radio et tuyaux visibles ; flammes, fumée et jets d'eau plus vrais ; arbres variés.
- **3.6.1** : décors 3D plus réalistes : façades peintes avec fenêtres, volets, balcons à rambardes, toits de tuiles et cheminées, commerces avec enseignes et stores, trottoirs, passages piétons, lampadaires, bancs, panneaux ; routes avec lignes, glissières et bas-côtés ; nature plus variée (rochers, buissons, herbes, sentiers, plage, rivière, champs, ferme, Camargue).
- **3.6.0** : vue 3D en temps réel (à l'ouverture, ce qui s'est déjà passé est rejoué : un hélicoptère arrivé depuis longtemps est déjà posé) ; les engins arrivent et repartent par une voie libre sans se traverser, les personnes s'évitent et contournent les véhicules ; équipages plus vrais : un équipier s'écarte pour les messages radio (quand l'engin parle à la radio dans le jeu), un autre remplit la fiche sur la tablette, le sac, l'oxygène ou le défibrillateur sont pris à l'arrière du VSAV ou apportés de l'hélicoptère, brancard amené par deux équipiers, tuyaux déroulés jusqu'aux lances, conducteur à la pompe ; la vue 3D se ferme à la fin de l'intervention, et les interventions terminées quittent la carte (plus de bouton 3D) ; échelle de douleur 0 à 10 aussi sur la fiche pompiers ; après avoir raccroché, la fiche reste ouverte 2 minutes (au lieu de 2 secondes) pour la finir et la transmettre.
- **3.5.0** : appels en doublon : c'est toujours un collègue qui décroche, et il prévient tout de suite (plus de rappel pour la même affaire quelques minutes après) ; radio : les lettres des engins dites une par une comme dans l'alphabet (« Vé. Èsse. Ah. Vé. »), voix plus posée et plus claire (moins de grésillement) ; les équipes radio et les appelants répondent à la question posée (âge, conscience, douleur, fumée…) au lieu de tout raconter ; la fiche se remplit toute seule par défaut, sur ordinateur aussi, et la nature de l'appel (donc le type de fiche) est reconnue automatiquement, modifiable ; l'écran du début laisse la barre du haut utilisable (réglages, aide, suivi, missions, récompenses, disposition).
- **3.4.0** : vue 3D des interventions (bouton « 🎥 Voir en 3D » dans l'onglet Interventions et sur la carte) : les 123 missions ont leur propre mise en scène (appartement ou maison vus en coupe, rue, route, autoroute, forêt, montagne, falaise, plage, rivière, ferme, commerce, salle de spectacle…), la situation sur place puis chaque engin engagé qui arrive quand il arrive dans le jeu, avec son équipage au travail (soins et brancard, lances, grande échelle, désincarcération, plongeurs, hélicoptère, police, RAID) ; Three.js (libre, gratuit) rangé dans le jeu pour marcher sans Internet. Appels en doublon pendant qu'on est en ligne : un collègue décroche, prévient par une notification avec toutes les infos, et on ajoute sa fiche à l'affaire (« ➕ Ajouter la fiche d'un collègue », noté). Voix : les appelants et la radio parlent normalement (plus de bégaiements, de « euh » ni de bruits de bouche), sauf les personnes confuses.
- **Appli Android v2** : dossier `android/` (Trusted Web Activity) : l'appli ouvre https://joshuacanu368-blip.github.io/urgence18/v2/ en plein écran dans Chrome (micro, voix, cloud et mises à jour comme sur le site). Fabrication : `cd android` puis `gradlew assembleRelease` (la clé de signature `urgence18.keystore` et `keystore.properties` restent sur le PC, jamais sur GitHub).
- **2.16.1** : page de téléchargement de l'appli Android https://joshuacanu368-blip.github.io/urgence18/app/ (le téléchargement de l'APK démarre tout seul). L'appli ouvre le jeu avec `?apk=N` ; si une APK plus récente est publiée (`download/apk.json`), le jeu affiche « Nouvelle version de l'appli Android ». Publier une nouvelle APK : augmenter `versionCode` (et `?apk=` dans strings.xml), `gradlew assembleRelease`, puis `node scripts/publish-apk.mjs`. Le service worker de la v1 ne capture plus la V3 ni la page de l'appli.
- **2.16.2** : comptes en ligne rebranchés sur le nouveau serveur (voir 3.2.5 dans la V3).
- **2.16.4** : bouton « 🏙 V3 » en haut pour ouvrir la version 3 « Ma ville ».
- **2.16.3** : VSAV mieux prononcé à la radio (le « A » n'est plus avalé : « Vé. Èsse. Aa. Vé. »).
- **2.5** : les sigles sont épelés lettre par lettre (« èf, pé, té » pour FPT, au lieu de « PS ») ; nouvelle sonnerie d'alerte de caserne et nouvelle sonnerie de téléphone, avec 5 sonneries au choix pour chacune dans les Réglages (bouton Écouter) ; bouton « Transmettre la fiche aux engins en route » (fiche et onglet Interventions) : adresse, étage, digicode, état de la victime, dangers… envoyés par radio, les engins accusent réception.
- **2.4** : écran de connexion (créer un compte opérateur ou se connecter) ; avec « Rester connecté », l'appareil est reconnu et la connexion devient automatique ; déconnexion dans Réglages → Compte. Les comptes et la progression de chacun sont enregistrés dans le navigateur de l'appareil (mot de passe jamais gardé en clair) ; le premier compte récupère la progression déjà jouée.
- **2.3** : au décroché, on choisit le type de fiche (pompiers, police ou secours médical) et la fiche s'adapte (auteurs et fuite pour la police, bilan médical détaillé pour le secours, risques et propagation pour les pompiers) ; seuls les départs sont signalés (annonce en caserne), les fins et retours sont simplement notés à la radio, sans bip ni acquittement, et ne s'entendent que si la voix radio est activée ; bouton « Disposition » pour échanger les panneaux, tirer les séparateurs entre les colonnes et choisir une disposition toute prête (retenue dans le navigateur).
- **2.2** : annonce en caserne avec nouvelle sonnerie (« Départ FPT 1, VSAV 1… ») au lieu de la radio ; poste opérateur plus professionnel sur ordinateur (barre d'état avec voyants, lignes téléphoniques L1/L2, prise de poste, raccourcis F4 F2 F6 F7 F8 F9 F10) ; fiche de traitement de l'alerte détaillée en 6 parties (requérant, localisation, nature, victime, environnement, transmission) ; nouvelle fiche vierge automatiquement une fois l'appel terminé et les secours engagés (ou bouton « Fiche terminée ») ; les appelants comprennent beaucoup plus de façons de poser les questions, même avec des fautes.
- **Adresses** : la version 1 reste à l'adresse principale https://joshuacanu368-blip.github.io/urgence18/ ; la version 2 est à https://joshuacanu368-blip.github.io/urgence18/v2/ (le site est assemblé par `scripts/build-site.mjs` ; la version 1 est une copie figée dans `public/v1`).
- **2.1 (09/12/2026)** — un nouvel appel n'arrive plus quand vous êtes au téléphone (ni appel en cours, ni en attente, ni qui sonne) : il arrive une fois raccroché, après un court répit. La fiche se vide quand l'affaire est clôturée. L'alerte en caserne annonce d'abord les départs (« Départ FPT 2, départ VSAV 1… ») puis les répète. Radio plus fiable : message préparé en entier avant d'être lu (plus de coupures), alertes prioritaires jamais perdues, attente de la fin de la phrase de l'appelant au lieu de sauter le message, son moins saturé. Deux nouvelles voix (Gilles et MLS 1840, voix d'hommes) et de nouveaux packs : voix d'hommes, voix en plus, intégral (6 voix).
- **2.0 (09/12/2026)** — nouvelle interface façon logiciel de CTA : couleurs neutres, angles nets, conversation affichée comme un journal horodaté ; nouvel agencement sur ordinateur (appels + radio à gauche, communication, fiche, puis carte + moyens, tout en pleine hauteur) ; téléphone plus aéré (fiche sur une colonne, gros boutons, infos repliées). Demandes de renfort à **accorder ou refuser** (encart dédié, boutons dans la radio et les interventions) ; certaines demandes sont inutiles et doivent être refusées, la note en tient compte. **Alerte en caserne** : tonalités puis annonce « Centre de secours de Tarascon. Départ VSAV 1, départ FPT 1. Pour feu d'appartement… » à chaque engagement (commissariat, brigade ou SMUR selon le service). Sur ordinateur, seule l'adresse est notée automatiquement dans la fiche (vous tapez le reste) et l'appelant patiente presque deux fois plus longtemps ; écrire dans la fiche compte comme une activité (réglable dans Paramètres).

- **0.9 (09/12/2026)** — 12 nouveaux appels police / gendarmerie : agent de sécurité qui retient un voleur dans un magasin, vol à l'arraché, voiture en train d'être volée, tapage entre voisins, homme menaçant avec un couteau, faux plombier chez une personne âgée, personne suivie dans la rue la nuit, enfant perdu, conducteur ivre, délit de fuite, rôdeur sur un parking, dégradations, rodéo urbain ; nouveaux motifs dans la fiche (catégorie « Circulation ») ; l'appelant comprend mieux « il est toujours avec vous ? », « vous êtes blessé ? » et « il est parti dans quelle direction ? ».

- **0.8 (08/12/2026)** — pause des appels (plus de nouveaux appels, mais les engins, la radio et les interventions continuent) ou pause totale ; messages radio lus à voix haute avec un vrai son de talkie-walkie (« kshhh », voix étroite et saturée, souffle), chaque engin avec sa voix, réglable (🔊 Voix radio) ; le bandeau de double appel ne bloque plus les onglets ; appels de tous les services quel que soit le poste (à transmettre au bon service), rythme des appels réglable et bouton « ➕ Appel » ; budget du centre : chaque affaire rapporte de l'argent selon la note, et la boutique « 🛒 Acheter » permet d'acheter de nouvelles unités (VSAV, FPT, SMUR, hélico, patrouilles…) qui restent d'une partie à l'autre ; correction : le compte rendu des équipes n'est plus remplacé par le bilan d'appel dans l'évaluation.
- **0.7 (08/12/2026)** — téléphone mieux agencé (plus rien ne dépasse de l'écran, bouton « 📝 Fiche » dans la barre du bas) ; bandeau « 📋 Infos recueillies » sous la conversation ; bilan d'appel rédigé et enregistré automatiquement quand on raccroche, transmissible en un clic aux engins engagés et aux services partenaires ; l'appelant comprend beaucoup mieux les tournures courantes (« je vous envoie les pompiers », « qu'est-ce qui vous arrive ? », « vous habitez où ? »…), acquiesce au lieu de dire « je n'ai pas compris », et une astuce explique quand il panique trop pour répondre ; double appel : signal d'appel discret au lieu de la grosse sonnerie quand on est déjà en ligne, et bouton « 🔕 Couper la sonnerie ».
- **0.6 (08/12/2026)** — voix ultra-réalistes : de vraies voix humaines neuronales (Piper), calculées dans le navigateur, gratuites, téléchargées une seule fois puis utilisables hors ligne (pack essentiel 2 voix, 102 Mo ; pack complet 4 voix, 223 Mo) ; son de téléphone, intonation, voix qui tremble sous le stress, vrai chuchotement ; timbre et débit propres à chaque appelant. Nouveau paramètre « Remplir automatiquement la fiche » (nom, étage, appartement, digicode, interphone, victimes, repères… notés dès que l'appelant répond ; désactivable). Nouveau bouton « 📡 Localiser le téléphone de l'appelant » (onglet Localisation et assistant d'envoi) : position GPS / Wi-Fi / antenne relais avec cercle de précision sur la carte, pour les appelants qui ne connaissent pas l'adresse.
- **0.5 (08/12/2026)** — choix du poste au démarrage : plateforme 112 (tous services), CTA pompiers (18), police / gendarmerie (17) ou SAMU (15) ; commissariats, brigades de gendarmerie, BAC, PSIG, unité d'intervention spécialisée, SMUR, ambulances et hélicoptère sanitaire ; 11 nouveaux scénarios fictifs (cambriolage en cours, violences conjugales, agression, braquage, rixe, prise d'otages, arrêt cardiaque, AVC, attaque armée multi-sites avec plusieurs appels successifs) ; les appelants cachés **chuchotent** ; bouton « 📞 Informer le 17 / 15 / 18 » : le service partenaire engage lui-même ses moyens ; **assistant « 🚨 Envoyer des secours »** en 3 étapes (adresse détectée → motif suggéré → véhicules les plus proches pré-cochés) ; micro plus fiable (choix parmi 5 transcriptions, correction des communes, rues et sigles) ; les scénarios d'un grade supérieur restent jouables après confirmation.
- **0.4 (08/12/2026)** — voix plus humaines : une voix différente à chaque appel (voix « naturelles » de l'appareil en priorité) avec un timbre et un débit propres à chaque appelant ; intonation qui suit l'émotion phrase par phrase (panique, agacement, soulagement, hésitation) ; soupirs, inspirations, halètements, sanglots, « tss » et toux synthétisés ; l'appelant s'agace quand on lui fait répéter (et le montre). Astuce : sur PC, Microsoft Edge propose des voix naturelles bien plus réalistes que Chrome.
- **0.3 (08/12/2026)** — publication sur GitHub Pages ; application installable (PWA) sur téléphone et PC, jouable hors ligne ; mises à jour en un clic via le bandeau « Mise à jour disponible » ; le jeu fonctionne sans serveur (sauvegarde dans le navigateur) tout en gardant la version locale `.bat`.
- **0.2 (08/12/2026)** — fiche et panneaux qui défilent correctement, textes plus grands, bouton « Rechercher et valider l'adresse » dans la fiche ; version téléphone (onglets en bas, gros boutons, lancement réseau local) ; micro ouvert en permanence avec bouton pour le couper et filtre anti-écho ; correction d'un plantage de la carte quand elle est cachée.
- **0.1 (07/12/2026)** — première version jouable complète (voir tableau ci-dessus).

Données : © contributeurs OpenStreetMap, IGN Géoplateforme, Base Adresse Nationale (data.gouv.fr), itinéraires OSRM. Casernes, personnes, numéros (tranche 06 39 98 réservée à la fiction) et événements sont fictifs.
