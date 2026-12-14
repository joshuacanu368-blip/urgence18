-- URGENCE 18 (v2.11) : codes de secours (mot de passe oublié sans email).
-- À coller dans Supabase → SQL Editor → Run (après supabase.sql et supabase-email.sql).
-- Le code de secours est gardé chiffré (bcrypt), comme un mot de passe : personne ne peut le lire.

create table if not exists public.u18_recovery (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  code_hash  text not null,
  updated_at timestamptz not null default now()
);
alter table public.u18_recovery enable row level security;
revoke all on public.u18_recovery from anon, authenticated; -- accessible seulement par les fonctions ci-dessous

-- Le joueur connecté enregistre (ou remplace) son code de secours
create or replace function public.u18_set_recovery(code text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(coalesce(code, '')) < 12 then return false; end if;
  insert into public.u18_recovery(user_id, code_hash, updated_at)
    values (auth.uid(), extensions.crypt(upper(code), extensions.gen_salt('bf')), now())
  on conflict (user_id) do update set code_hash = excluded.code_hash, updated_at = now();
  return true;
end $$;

-- Le joueur connecté a-t-il déjà un code de secours ?
create or replace function public.u18_has_recovery() returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.u18_recovery where user_id = auth.uid());
$$;

-- Mot de passe oublié : pseudo (ou email) + code de secours → nouveau mot de passe, et nouveau code.
-- Renvoie l'email de connexion du compte si le code est bon, sinon null.
create or replace function public.u18_reset_password(p text, code text, newpwd text, newcode text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid; em text;
begin
  if length(coalesce(newpwd, '')) < 6 or length(coalesce(newcode, '')) < 12 then return null; end if;
  select u.id, u.email into uid, em from auth.users u
    left join public.u18_pseudos s on s.user_id = u.id
    join public.u18_recovery r on r.user_id = u.id
    where (s.pseudo_key = lower(trim(p)) or lower(u.email) = lower(trim(p)) or lower(u.raw_user_meta_data->>'contact') = lower(trim(p)))
      and r.code_hash = extensions.crypt(upper(trim(code)), r.code_hash)
    limit 1;
  if uid is null then perform pg_sleep(1); return null; end if; -- ralentit les essais au hasard
  update auth.users set encrypted_password = extensions.crypt(newpwd, extensions.gen_salt('bf')), updated_at = now() where id = uid;
  update public.u18_recovery set code_hash = extensions.crypt(upper(newcode), extensions.gen_salt('bf')), updated_at = now() where user_id = uid;
  return em;
end $$;

-- Connexion avec le pseudo OU l'email de contact (l'email n'est rendu que si le mot de passe est bon)
create or replace function public.u18_login_email(p text, pwd text) returns text
language sql security definer set search_path = '' stable as $$
  select u.email from auth.users u left join public.u18_pseudos s on s.user_id = u.id
  where (s.pseudo_key = lower(trim(p)) or lower(u.raw_user_meta_data->>'contact') = lower(trim(p)))
    and u.encrypted_password = extensions.crypt(pwd, u.encrypted_password)
  limit 1;
$$;

-- Un pseudo réservé par une inscription jamais terminée (email jamais vérifié) redevient libre
create or replace function public.u18_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text := lower(trim(new.raw_user_meta_data->>'pseudo'));
begin
  if k is not null and k <> '' then
    delete from public.u18_pseudos s using auth.users u
      where s.user_id = u.id and s.pseudo_key = k and u.email_confirmed_at is null and u.id <> new.id;
    insert into public.u18_pseudos(pseudo_key, pseudo, user_id) values (k, trim(new.raw_user_meta_data->>'pseudo'), new.id);
  end if;
  return new;
end $$;

revoke all on function public.u18_set_recovery(text) from public;
revoke all on function public.u18_has_recovery() from public;
revoke all on function public.u18_reset_password(text, text, text, text) from public;
grant execute on function public.u18_set_recovery(text) to authenticated;
grant execute on function public.u18_has_recovery() to authenticated;
grant execute on function public.u18_reset_password(text, text, text, text) to anon, authenticated;
grant execute on function public.u18_login_email(text, text) to anon, authenticated;
