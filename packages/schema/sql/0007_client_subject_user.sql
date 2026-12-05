-- A client is a machine identity that acts as a real Supabase Auth user.
-- `user_id` remains the Patiom owner (for dashboard listing and stats), while
-- `subject_user_id` is the Supabase user whose `auth.uid()` the token carries.
alter table patiom.clients
  add column if not exists subject_user_id uuid;

-- Existing clients keep their previous token subject until they are re-created
-- or matched to a real user by email below.
update patiom.clients
set subject_user_id = user_id
where subject_user_id is null;

update patiom.clients c
set subject_user_id = u.id
from auth.users u
where c.subject_user_id = c.user_id
  and c.email is not null
  and lower(c.email) = lower(u.email);

create index if not exists clients_subject_user_idx
  on patiom.clients(subject_user_id);

drop function if exists public.patiom_create_client(text, text[], text);
drop function if exists patiom.create_client(text, text[], text);

create or replace function patiom.create_client(
  p_name text,
  p_scopes text[] default '{}',
  p_email text default null,
  p_subject_user_id uuid default null
)
returns table(client_id text, client_secret text)
language plpgsql
security definer
set search_path = patiom, public, extensions, auth
as $$
declare
  v_user uuid := auth.uid();
  v_subject uuid := coalesce(p_subject_user_id, v_user);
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
  if v_subject is null then
    raise exception 'subject user required' using errcode = '22023';
  end if;
  if p_subject_user_id is not null
     and not exists (select 1 from auth.users where id = p_subject_user_id) then
    raise exception 'subject user not found' using errcode = '22023';
  end if;

  v_email := coalesce(
    nullif(trim(p_email), ''),
    (select email from auth.users where id = v_subject)
  );

  insert into patiom.clients (
    id, user_id, subject_user_id, email, name, secret_hash, secret_prefix, scopes
  )
  values (
    v_id,
    v_user,
    v_subject,
    v_email,
    trim(p_name),
    patiom._hash_secret(v_secret),
    left(v_secret, 12),
    coalesce(p_scopes, '{}')
  );

  insert into patiom.audit (user_id, client_id, event, detail)
  values (
    v_user,
    v_id,
    'client_created',
    jsonb_build_object(
      'name', p_name,
      'scopes', p_scopes,
      'subjectUserId', v_subject
    )
  );

  return query select v_id, v_secret;
end;
$$;

revoke all on function patiom.create_client(text, text[], text, uuid) from public;
grant execute on function patiom.create_client(text, text[], text, uuid) to authenticated;

create or replace function public.patiom_create_client(
  p_name text,
  p_scopes text[] default '{}',
  p_email text default null,
  p_subject_user_id uuid default null
)
returns table(client_id text, client_secret text)
language sql
security definer
set search_path = patiom, public, auth
as $$
  select * from patiom.create_client(p_name, p_scopes, p_email, p_subject_user_id)
$$;

revoke all on function public.patiom_create_client(text, text[], text, uuid) from public;
grant execute on function public.patiom_create_client(text, text[], text, uuid) to authenticated;

create or replace function patiom.verify_client(p_client_id text, p_client_secret text)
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

  -- Audit stays owner-scoped so the dashboard's token stats still work.
  insert into patiom.audit (user_id, client_id, event, detail)
  values (
    v_row.user_id,
    v_row.id,
    'token_issued',
    jsonb_build_object('scopes', v_row.scopes)
  );

  return jsonb_build_object(
    'user_id', coalesce(v_row.subject_user_id, v_row.user_id),
    'email', v_row.email,
    'scopes', v_row.scopes,
    'use_count', v_count
  );
end;
$$;

revoke all on function patiom.verify_client(text, text) from public;
grant execute on function patiom.verify_client(text, text) to anon, authenticated;
