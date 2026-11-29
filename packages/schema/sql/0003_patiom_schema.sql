-- Rename the original `zelko` data plane to `patiom`, in place.
--
-- Existing rows (including the HMAC pepper in patiom.settings) are preserved,
-- so client secrets, schemas, and policies keep working. The public
-- `zelko_*` RPCs are recreated as aliases over the new `patiom_*` functions
-- for a zero-downtime deploy; they can be dropped with
-- 0004_drop_zelko_aliases.sql once the API and dashboard use the new names.
--
-- Run this before 0001_patiom.sql. Fresh installs are a no-op here.

do $rename$
begin
  if exists (select 1 from pg_namespace where nspname = 'zelko')
     and not exists (select 1 from pg_namespace where nspname = 'patiom') then
    alter schema zelko rename to patiom;
  end if;
end
$rename$;

do $aliases$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'patiom'
      and p.proname = 'verify_client'
  ) then
    execute $sql$
      drop function if exists public.zelko_create_client(text, text[]);
      create or replace function public.zelko_create_client(
        p_name text,
        p_scopes text[] default '{}',
        p_email text default null
      )
      returns table(client_id text, client_secret text)
      language sql
      security definer
      set search_path = patiom, public, auth
      as $body$ select * from patiom.create_client(p_name, p_scopes, p_email) $body$;
      revoke all on function public.zelko_create_client(text, text[], text) from public;
      grant execute on function public.zelko_create_client(text, text[], text) to authenticated;

      create or replace function public.zelko_list_clients()
      returns table(
        id text,
        name text,
        scopes text[],
        created_at timestamptz,
        last_used_at timestamptz,
        revoked_at timestamptz
      )
      language sql
      security definer
      set search_path = patiom, public, auth
      as $body$ select * from patiom.list_clients() $body$;
      revoke all on function public.zelko_list_clients() from public;
      grant execute on function public.zelko_list_clients() to authenticated;

      create or replace function public.zelko_revoke_client(p_id text)
      returns boolean
      language sql
      security definer
      set search_path = patiom, public, auth
      as $body$ select patiom.revoke_client(p_id) $body$;
      revoke all on function public.zelko_revoke_client(text) from public;
      grant execute on function public.zelko_revoke_client(text) to authenticated;

      create or replace function public.zelko_rotate_client(p_id text)
      returns table(client_id text, client_secret text)
      language sql
      security definer
      set search_path = patiom, public, auth
      as $body$ select * from patiom.rotate_client(p_id) $body$;
      revoke all on function public.zelko_rotate_client(text) from public;
      grant execute on function public.zelko_rotate_client(text) to authenticated;

      create or replace function public.zelko_verify_client(
        p_client_id text,
        p_client_secret text
      )
      returns jsonb
      language sql
      security definer
      set search_path = patiom, public, auth
      as $body$ select patiom.verify_client(p_client_id, p_client_secret) $body$;
      revoke all on function public.zelko_verify_client(text, text) from public;
      grant execute on function public.zelko_verify_client(text, text) to anon, authenticated;
    $sql$;
  end if;
end
$aliases$;

do $version$
begin
  if to_regclass('patiom.schema_version') is not null then
    insert into patiom.schema_version (version) values (3) on conflict do nothing;
  end if;
end
$version$;
