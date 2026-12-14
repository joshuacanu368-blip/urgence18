-- URGENCE 18 V3 « Ma ville » : progression séparée de la v2 (même compte, autre sauvegarde).
-- À copier-coller une seule fois dans Supabase → SQL Editor → New query → Run.

create table if not exists public.u18_progress_v3 (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name       text,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Accès par l'API pour les opérateurs connectés seulement (les visiteurs anonymes n'ont aucun accès)
revoke all on public.u18_progress_v3 from anon;
grant select, insert, update on public.u18_progress_v3 to authenticated;

-- Sécurité : chaque opérateur ne peut lire et modifier QUE sa propre progression.
alter table public.u18_progress_v3 enable row level security;

drop policy if exists "lire sa progression v3" on public.u18_progress_v3;
drop policy if exists "creer sa progression v3" on public.u18_progress_v3;
drop policy if exists "modifier sa progression v3" on public.u18_progress_v3;

create policy "lire sa progression v3" on public.u18_progress_v3
  for select to authenticated using (auth.uid() = user_id);
create policy "creer sa progression v3" on public.u18_progress_v3
  for insert to authenticated with check (auth.uid() = user_id);
create policy "modifier sa progression v3" on public.u18_progress_v3
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

select 'ok' as resultat;
