-- Paiements en ligne Fondeka : à exécuter une fois dans Supabase > SQL Editor.
create table if not exists public.paiements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fondeka_ref text,
  methode text,
  montant numeric,
  devise text,
  statut text not null default 'en_attente',   -- en_attente | paye | echoue
  event_id text,
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.paiements enable row level security;
drop policy if exists "lire ses paiements" on public.paiements;
create policy "lire ses paiements" on public.paiements for select using (auth.uid() = user_id);
-- Aucune politique d'écriture : seules les fonctions serveur (clé de service) écrivent.

-- Mise à jour (formules mensuelle / annuelle) : à exécuter si la table existe déjà.
alter table public.paiements add column if not exists jours integer;
