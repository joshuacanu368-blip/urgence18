-- URGENCE 18 (v2.10) : comptes avec email + pseudo unique + connexion par pseudo.
-- À coller dans Supabase → SQL Editor → Run (une seule fois, après supabase.sql).

-- 1) Pseudos (uniques, sans tenir compte des majuscules)
create table if not exists public.u18_pseudos (
  pseudo_key text primary key,
  pseudo     text not null,
  user_id    uuid not null unique references auth.users(id) on delete cascade
);
alter table public.u18_pseudos enable row level security;
revoke all on public.u18_pseudos from anon, authenticated;
grant select, insert, update on public.u18_pseudos to authenticated;
drop policy if exists "u18 pseudo lire" on public.u18_pseudos;
drop policy if exists "u18 pseudo creer" on public.u18_pseudos;
drop policy if exists "u18 pseudo modifier" on public.u18_pseudos;
create policy "u18 pseudo lire" on public.u18_pseudos for select to authenticated using (user_id = auth.uid());
create policy "u18 pseudo creer" on public.u18_pseudos for insert to authenticated with check (user_id = auth.uid());
create policy "u18 pseudo modifier" on public.u18_pseudos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2) À l'inscription, le pseudo est réservé (refus si déjà pris).
--    Un pseudo réservé par une inscription jamais vérifiée se libère au bout d'un jour.
create or replace function public.u18_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text := lower(trim(new.raw_user_meta_data->>'pseudo'));
begin
  if k is not null and k <> '' then
    delete from public.u18_pseudos s using auth.users u
      where s.user_id = u.id and s.pseudo_key = k and u.email_confirmed_at is null and u.created_at < now() - interval '1 day';
    insert into public.u18_pseudos(pseudo_key, pseudo, user_id) values (k, trim(new.raw_user_meta_data->>'pseudo'), new.id);
  end if;
  return new;
end $$;
drop trigger if exists u18_on_new_user on auth.users;
create trigger u18_on_new_user after insert on auth.users for each row execute function public.u18_new_user();

-- 3) Les comptes d'avant (pseudo seul) gardent leur pseudo
insert into public.u18_pseudos(pseudo_key, pseudo, user_id)
  select lower(trim(raw_user_meta_data->>'name')), trim(raw_user_meta_data->>'name'), id from auth.users
  where coalesce(trim(raw_user_meta_data->>'name'), '') <> ''
on conflict do nothing;

-- 4) Le pseudo est-il libre ? (ne dévoile rien d'autre)
create or replace function public.u18_pseudo_free(p text) returns boolean
language sql security definer set search_path = '' stable as $$
  select not exists (
    select 1 from public.u18_pseudos s join auth.users u on u.id = s.user_id
    where s.pseudo_key = lower(trim(p)) and (u.email_confirmed_at is not null or u.created_at > now() - interval '1 day'));
$$;

-- 5) Connexion par pseudo : renvoie l'email du compte SEULEMENT si le mot de passe est bon
--    (personne ne peut découvrir l'email d'un joueur à partir de son pseudo).
create or replace function public.u18_login_email(p text, pwd text) returns text
language sql security definer set search_path = '' stable as $$
  select u.email from public.u18_pseudos s join auth.users u on u.id = s.user_id
  where s.pseudo_key = lower(trim(p)) and u.encrypted_password = extensions.crypt(pwd, u.encrypted_password);
$$;

revoke all on function public.u18_pseudo_free(text) from public;
revoke all on function public.u18_login_email(text, text) from public;
grant execute on function public.u18_pseudo_free(text) to anon, authenticated;
grant execute on function public.u18_login_email(text, text) to anon, authenticated;
