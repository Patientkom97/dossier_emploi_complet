// Configuration Supabase (la clé « publishable » est publique par conception)
const SB_URL='https://ncktrdsdmccwfqestdkk.supabase.co';
const SB_KEY='sb_publishable_rTwHXl1AUYkaxFy58OJHjw_h-KJYT9_';

// ---- Offre Premium (à adapter) ----
const TRIAL_DAYS=30;                 // durée de l'essai gratuit complet (les clés d'accès donnent Premium immédiatement)
const LAUNCH_DATE='2026-11-09';      // les comptes plus anciens démarrent leur essai à cette date

// Indicatif pays par défaut (un numéro saisi « 0812345678 » devient +243812345678)
const DEFAULT_CC='243';

// Paiement en ligne Fondeka : aucune clé ici (elles sont dans Supabase > Edge Functions > Secrets)

// Paiement en ligne : false = bouton masqué (seules les clés d'accès WhatsApp restent proposées). Passer à true quand un prestataire est intégré.
const PAIEMENT_EN_LIGNE=true;

// Les prix et durées (2 USD / 30 jours, 20 USD / 365 jours) sont fixés côté serveur dans la fonction « creer-paiement ».
