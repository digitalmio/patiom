-- Patiom data plane for a Supabase project.
-- Apply once with a privileged connection (Management API SQL, psql, or
-- `supabase db push`). Runtime operations go through the RPCs below; clients
-- never need direct table access.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists patiom;

revoke all on schema patiom from public;
grant usage on schema patiom to anon, authenticated;

create table if not exists patiom.settings (
  key text primary key,
  value text not null
);

insert into patiom.settings (key, value)
values ('pepper', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

create table if not exists patiom.clients (
  id text primary key,
  user_id uuid not null,
  email text,
  name text not null,
  secret_hash text not null,
  secret_prefix text not null,
  scopes text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists patiom_clients_user_idx on patiom.clients(user_id);
create index if not exists patiom_clients_hash_idx on patiom.clients(secret_hash);

create table if not exists patiom.audit (
  id bigserial primary key,
  user_id uuid,
  client_id text,
  event text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists patiom.schema_version (
  version integer primary key,
  applied_at timestamptz not null default now()
);
insert into patiom.schema_version (version) values (1) on conflict do nothing;

alter table patiom.clients enable row level security;
alter table patiom.audit enable row level security;

-- No direct table access from the API roles. All operations are RPCs.
revoke all on all tables in schema patiom from anon, authenticated;

-- Helpers ------------------------------------------------------------------

create or replace function patiom._pepper()
returns text
language sql
stable
security definer
set search_path = patiom, public, extensions
as $$
  select value from patiom.settings where key = 'pepper'
$$;

revoke all on function patiom._pepper() from public;

create or replace function patiom._hash_secret(p_secret text)
returns text
language sql
stable
security definer
set search_path = patiom, public, extensions
as $$
  select encode(extensions.hmac(p_secret, patiom._pepper(), 'sha256'), 'hex')
$$;

revoke all on function patiom._hash_secret(text) from public;

-- Client lifecycle ---------------------------------------------------------

drop function if exists public.patiom_create_client(text, text[]);
drop function if exists patiom.create_client(text, text[]);

create or replace function patiom.create_client(
  p_name text,
  p_scopes text[] default '{}',
  p_email text default null
)
returns table(client_id text, client_secret text)
language plpgsql
security definer
set search_path = patiom, public, extensions, auth
as $$
declare
  v_user uuid := auth.uid();
  v_id text := 'cli_' || encode(extensions.gen_random_bytes(12), 'hex');
  v_secret text := 'zcs_' || encode(extensions.gen_random_bytes(32), 'hex');
  v_email text;
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'name required' using errcode = '22023';
  end if;
  if length(p_name) > 100 then
    raise exception 'name too long' using errcode = '22023';
  end if;

  v_email := coalesce(nullif(trim(p_email), ''), (select email from auth.users where id = v_user));

  insert into patiom.clients (id, user_id, email, name, secret_hash, secret_prefix, scopes)
  values (
    v_id,
    v_user,
    v_email,
    trim(p_name),
    patiom._hash_secret(v_secret),
    left(v_secret, 12),
    coalesce(p_scopes, '{}')
  );

  insert into patiom.audit (user_id, client_id, event, detail)
  values (v_user, v_id, 'client_created', jsonb_build_object('name', p_name, 'scopes', p_scopes));

  return query select v_id, v_secret;
end;
$$;

revoke all on function patiom.create_client(text, text[], text) from public;
grant execute on function patiom.create_client(text, text[], text) to authenticated;

drop function if exists patiom.list_clients();

create function patiom.list_clients()
returns table(
  id text,
  name text,
  scopes text[],
  created_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz
)
language sql
stable
security definer
set search_path = patiom, public, auth
as $$
  select c.id, c.name, c.scopes, c.created_at, c.last_used_at, c.revoked_at
  from patiom.clients c
  where c.user_id = auth.uid()
  order by c.created_at desc
$$;

revoke all on function patiom.list_clients() from public;
grant execute on function patiom.list_clients() to authenticated;

drop function if exists patiom.revoke_client(text);

create function patiom.revoke_client(p_id text)
returns boolean
language plpgsql
security definer
set search_path = patiom, public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  update patiom.clients
  set revoked_at = now()
  where id = p_id and user_id = v_user and revoked_at is null;

  if found then
    insert into patiom.audit (user_id, client_id, event)
    values (v_user, p_id, 'client_revoked');
    return true;
  end if;
  return false;
end;
$$;

revoke all on function patiom.revoke_client(text) from public;
grant execute on function patiom.revoke_client(text) to authenticated;

drop function if exists patiom.rotate_client(text);

create function patiom.rotate_client(p_id text)
returns table(client_id text, client_secret text)
language plpgsql
security definer
set search_path = patiom, public, extensions, auth
as $$
declare
  v_user uuid := auth.uid();
  v_secret text := 'zcs_' || encode(extensions.gen_random_bytes(32), 'hex');
begin
  if v_user is null then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  update patiom.clients
  set secret_hash = patiom._hash_secret(v_secret),
      secret_prefix = left(v_secret, 12)
  where id = p_id and user_id = v_user and revoked_at is null;

  if not found then
    return;
  end if;

  insert into patiom.audit (user_id, client_id, event)
  values (v_user, p_id, 'client_rotated');

  return query select p_id, v_secret;
end;
$$;

revoke all on function patiom.rotate_client(text) from public;
grant execute on function patiom.rotate_client(text) to authenticated;

-- Token endpoint verification ----------------------------------------------
-- Called by the Patiom issuer with the project's publishable key. The client
-- secret is the credential; no user JWT is involved.

drop function if exists patiom.verify_client(text, text);

create function patiom.verify_client(p_client_id text, p_client_secret text)
returns jsonb
language plpgsql
security definer
set search_path = patiom, public, extensions, auth
as $$
declare
  v_row patiom.clients%rowtype;
  v_hash text;
begin
  if p_client_id is null or p_client_secret is null then
    return null;
  end if;

  v_hash := patiom._hash_secret(p_client_secret);

  select * into v_row
  from patiom.clients
  where id = p_client_id
    and secret_hash = v_hash
    and revoked_at is null
  limit 1;

  if not found then
    return null;
  end if;

  update patiom.clients set last_used_at = now() where id = v_row.id;

  return jsonb_build_object(
    'user_id', v_row.user_id,
    'email', v_row.email,
    'scopes', v_row.scopes
  );
end;
$$;

revoke all on function patiom.verify_client(text, text) from public;
grant execute on function patiom.verify_client(text, text) to anon, authenticated;

-- PostgREST only exposes the public schema by default, so provide thin
-- public wrappers with a `patiom_` prefix. The implementation stays in the
-- patiom schema; these are the RPC names the API calls.

drop function if exists public.patiom_create_client(text, text[]);
create or replace function public.patiom_create_client(
  p_name text,
  p_scopes text[] default '{}',
  p_email text default null
)
returns table(client_id text, client_secret text)
language sql
security definer
set search_path = patiom, public, auth
as $$
  select * from patiom.create_client(p_name, p_scopes, p_email)
$$;
revoke all on function public.patiom_create_client(text, text[], text) from public;
grant execute on function public.patiom_create_client(text, text[], text) to authenticated;

drop function if exists public.patiom_list_clients();
create function public.patiom_list_clients()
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
as $$
  select * from patiom.list_clients()
$$;
revoke all on function public.patiom_list_clients() from public;
grant execute on function public.patiom_list_clients() to authenticated;

drop function if exists public.patiom_revoke_client(text);
create function public.patiom_revoke_client(p_id text)
returns boolean
language sql
security definer
set search_path = patiom, public, auth
as $$
  select patiom.revoke_client(p_id)
$$;
revoke all on function public.patiom_revoke_client(text) from public;
grant execute on function public.patiom_revoke_client(text) to authenticated;

drop function if exists public.patiom_rotate_client(text);
create function public.patiom_rotate_client(p_id text)
returns table(client_id text, client_secret text)
language sql
security definer
set search_path = patiom, public, auth
as $$
  select * from patiom.rotate_client(p_id)
$$;
revoke all on function public.patiom_rotate_client(text) from public;
grant execute on function public.patiom_rotate_client(text) to authenticated;

drop function if exists public.patiom_verify_client(text, text);
create function public.patiom_verify_client(p_client_id text, p_client_secret text)
returns jsonb
language sql
security definer
set search_path = patiom, public, auth
as $$
  select patiom.verify_client(p_client_id, p_client_secret)
$$;
revoke all on function public.patiom_verify_client(text, text) from public;
grant execute on function public.patiom_verify_client(text, text) to anon, authenticated;

-- Make PostgREST pick up the new functions immediately.
notify pgrst, 'reload schema';

comment on schema patiom is 'Patiom M2M client credentials data plane';
comment on function patiom.verify_client(text, text) is 'Verifies a client secret for the Patiom issuer; returns null on failure';
