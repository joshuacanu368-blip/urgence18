// Adresse du « cloud » gratuit (Supabase) qui garde les comptes et la progression
// pour les retrouver sur un autre appareil.
// Tant que ces deux valeurs sont vides, le jeu fonctionne exactement comme avant : tout reste sur l'appareil.
// La « clé publique » (anon key) est faite pour être visible dans un site : elle ne donne accès
// qu'à ce que les règles de la base autorisent (chaque opérateur ne voit que ses propres données).
export const CLOUD = {
  url: 'https://lbthmfcwiiyhbhazmuey.supabase.co', // projet Supabase « urgence18 » (offre gratuite)
  key: 'sb_publishable_U1yafM4EGHGmIV4cp7v1CA_34GYmDzn', // clé publique (Project Settings → API Keys → Publishable)
};
