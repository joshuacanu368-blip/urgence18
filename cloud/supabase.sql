-- URGENCE 18 : table qui garde la progression de chaque opérateur dans le cloud (Supabase, gratuit).
-- À copier-coller une seule fois dans Supabase → SQL Editor → New query → Run.

create table if not exists public.u18_progress (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name       text,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Accès par l'API pour les opérateurs connectés seulement (les visiteurs anonymes n'ont aucun accès)
revoke all on public.u18_progress from anon;
grant select, insert, update on public.u18_progress to authenticated;

-- Sécurité : chaque opérateur ne peut lire et modifier QUE sa propre progression.
alter table public.u18_progress enable row level security;

drop policy if exists "lire sa progression" on public.u18_progress;
drop policy if exists "creer sa progression" on public.u18_progress;
drop policy if exists "modifier sa progression" on public.u18_progress;

create policy "lire sa progression" on public.u18_progress
  for select to authenticated using (auth.uid() = user_id);
create policy "creer sa progression" on public.u18_progress
  for insert to authenticated with check (auth.uid() = user_id);
create policy "modifier sa progression" on public.u18_progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
