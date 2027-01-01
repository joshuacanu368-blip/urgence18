# Activer les comptes en ligne (gratuit)

Sans cette étape, URGENCE 18 marche comme avant : les comptes restent sur chaque appareil.
Une fois le cloud branché, **même nom + même mot de passe sur un autre appareil = même compte, même progression**.

Le cloud utilisé est **Supabase**, offre gratuite (aucune carte bancaire demandée).

## 1. Créer le projet (5 minutes)

1. Aller sur https://supabase.com → **Start your project** → se connecter (avec GitHub, c'est le plus simple).
2. **New project** :
   - Name : `urgence18`
   - Database Password : en choisir un (on n'en aura pas besoin ensuite, mais le noter quelque part)
   - Region : *West EU (Paris)* ou *Central EU (Frankfurt)*
   - Plan : **Free**
3. Attendre 1 à 2 minutes que le projet soit prêt.

## 2. Créer la table

1. Menu de gauche → **SQL Editor** → **New query**.
2. Copier-coller tout le contenu du fichier `cloud/supabase-tout.sql` (toutes les tables V2 + V3), puis **Run**.
   Il doit afficher « Success. No rows returned ».

## 3. Pas d'e-mail de confirmation

Le jeu utilise un nom d'opérateur, pas une vraie adresse e-mail.
1. Menu de gauche → **Authentication** → **Sign In / Providers** → **Email**.
2. Décocher **Confirm email**, puis **Save**.

## 4. Donner l'adresse et la clé publique à Claude

Menu de gauche → **Project Settings** → **API Keys** (ou **Data API**) :
- **Project URL** : `https://xxxxxxxx.supabase.co`
- **anon public** (ou **publishable**) : une longue clé

Ces deux valeurs sont **publiques** (elles sont faites pour être dans un site web) : elles se collent dans
`public/js/cloud-config.js`. Ne jamais donner la clé **service_role** / **secret**.

## À savoir

- Sur l'offre gratuite, un projet qui n'est **pas utilisé pendant 7 jours** est mis en pause. Le robot GitHub
  `.github/workflows/garder-comptes-actifs.yml` l'en empêche (une petite requête tous les 2 jours). Sinon : **Restore project** dans Supabase. Le jeu continue de marcher en local pendant ce temps.
- Les comptes déjà créés sur un appareil : Réglages → Compte → **Mettre en ligne** (avec le mot de passe),
  ou simplement se déconnecter puis se reconnecter.
