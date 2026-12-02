-- Paginated audit events for the dashboard Logs page.

create index if not exists patiom_audit_user_time_idx
  on patiom.audit(user_id, created_at desc);

create or replace function patiom.audit_events(
  p_limit integer default 50,
  p_before timestamptz default null,
  p_event text default null
)
returns table(
  id bigint,
  event text,
  client_id text,
  client_name text,
  detail jsonb,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = patiom, public, auth
as $$
  select a.id, a.event, a.client_id, c.name, a.detail, a.created_at
  from patiom.audit a
  left join patiom.clients c on c.id = a.client_id
  where a.user_id = auth.uid()
    and (p_event is null or a.event = p_event)
    and (p_before is null or a.created_at < p_before)
  order by a.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;

revoke all on function patiom.audit_events(integer, timestamptz, text) from public;
grant execute on function patiom.audit_events(integer, timestamptz, text) to authenticated;

create or replace function public.patiom_audit_events(
  p_limit integer default 50,
  p_before timestamptz default null,
  p_event text default null
)
returns table(
  id bigint,
  event text,
  client_id text,
  client_name text,
  detail jsonb,
  created_at timestamptz
)
language sql
security definer
set search_path = patiom, public, auth
as $$
  select * from patiom.audit_events(p_limit, p_before, p_event)
$$;

revoke all on function public.patiom_audit_events(integer, timestamptz, text) from public;
grant execute on function public.patiom_audit_events(integer, timestamptz, text) to authenticated;

insert into patiom.schema_version (version) values (6) on conflict do nothing;
