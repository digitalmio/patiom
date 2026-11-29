-- Token usage counters and aggregate stats.
--
-- Token issuance already updates last_used_at. This migration adds a durable
-- use_count on each client and a token_issued audit row, then exposes a
-- per-owner stats RPC for the dashboard.

alter table patiom.clients
  add column if not exists use_count bigint not null default 0;

create index if not exists patiom_audit_token_events_idx
  on patiom.audit(event, created_at desc);

drop function if exists public.patiom_list_clients();
drop function if exists public.patiom_verify_client(text, text);
drop function if exists public.patiom_token_stats(integer);

drop function if exists patiom.list_clients();
drop function if exists patiom.verify_client(text, text);
drop function if exists patiom.token_stats(integer);

create function patiom.list_clients()
returns table(
  id text,
  name text,
  scopes text[],
  created_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  use_count bigint
)
language sql
stable
security definer
set search_path = patiom, public, auth
as $$
  select c.id, c.name, c.scopes, c.created_at, c.last_used_at, c.revoked_at, c.use_count
  from patiom.clients c
  where c.user_id = auth.uid()
  order by c.created_at desc
$$;

revoke all on function patiom.list_clients() from public;
grant execute on function patiom.list_clients() to authenticated;

create function patiom.verify_client(p_client_id text, p_client_secret text)
returns jsonb
language plpgsql
security definer
set search_path = patiom, public, extensions, auth
as $$
declare
  v_row patiom.clients%rowtype;
  v_hash text;
  v_count bigint;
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

  update patiom.clients
  set last_used_at = now(),
      use_count = use_count + 1
  where id = v_row.id
  returning use_count into v_count;

  insert into patiom.audit (user_id, client_id, event, detail)
  values (
    v_row.user_id,
    v_row.id,
    'token_issued',
    jsonb_build_object('scopes', v_row.scopes)
  );

  return jsonb_build_object(
    'user_id', v_row.user_id,
    'email', v_row.email,
    'scopes', v_row.scopes,
    'use_count', v_count
  );
end;
$$;

revoke all on function patiom.verify_client(text, text) from public;
grant execute on function patiom.verify_client(text, text) to anon, authenticated;

create function patiom.token_stats(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = patiom, public, auth
as $$
  with since as (
    select now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365))) as ts
  )
  select jsonb_build_object(
    'total', (
      select count(*)::bigint
      from patiom.audit a
      where a.event = 'token_issued'
        and a.user_id = auth.uid()
        and a.created_at >= (select ts from since)
    ),
    'activeClients', (
      select count(distinct a.client_id)::bigint
      from patiom.audit a
      where a.event = 'token_issued'
        and a.user_id = auth.uid()
        and a.created_at >= (select ts from since)
    ),
    'lastIssuedAt', (
      select max(a.created_at)
      from patiom.audit a
      where a.event = 'token_issued'
        and a.user_id = auth.uid()
        and a.created_at >= (select ts from since)
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.day, 'count', d.count) order by d.day)
      from (
        select date_trunc('day', a.created_at)::date as day, count(*)::bigint as count
        from patiom.audit a
        where a.event = 'token_issued'
          and a.user_id = auth.uid()
          and a.created_at >= (select ts from since)
        group by 1
      ) d
    ), '[]'::jsonb),
    'topClients', coalesce((
      select jsonb_agg(
        jsonb_build_object('clientId', t.client_id, 'name', t.name, 'count', t.count)
        order by t.count desc
      )
      from (
        select a.client_id, max(c.name) as name, count(*)::bigint as count
        from patiom.audit a
        left join patiom.clients c on c.id = a.client_id
        where a.event = 'token_issued'
          and a.user_id = auth.uid()
          and a.created_at >= (select ts from since)
        group by a.client_id
        order by count desc
        limit 5
      ) t
    ), '[]'::jsonb)
  )
$$;

revoke all on function patiom.token_stats(integer) from public;
grant execute on function patiom.token_stats(integer) to authenticated;

create function public.patiom_list_clients()
returns table(
  id text,
  name text,
  scopes text[],
  created_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  use_count bigint
)
language sql
security definer
set search_path = patiom, public, auth
as $$
  select * from patiom.list_clients()
$$;

revoke all on function public.patiom_list_clients() from public;
grant execute on function public.patiom_list_clients() to authenticated;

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

create function public.patiom_token_stats(p_days integer default 30)
returns jsonb
language sql
security definer
set search_path = patiom, public, auth
as $$
  select patiom.token_stats(p_days)
$$;

revoke all on function public.patiom_token_stats(integer) from public;
grant execute on function public.patiom_token_stats(integer) to authenticated;

insert into patiom.schema_version (version) values (5) on conflict do nothing;
