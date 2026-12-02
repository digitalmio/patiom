-- Patiom control plane on D1.
--
-- This database is only reachable through the Worker bindings. There is no
-- PostgREST/Data API surface and no service-role key.

create table if not exists owners (
  id text primary key,
  org_slug text unique not null,
  email text,
  created_at text not null
);

create table if not exists projects (
  ref text primary key,
  owner_id text not null,
  supabase_url text not null,
  publishable_key text not null,
  issuer_base text not null,
  status text not null,
  created_at text not null,
  owner_email text,
  oidc_issuer text,
  onboarded_at text,
  legacy_owner_id text,
  access_token_ttl_seconds integer not null default 900
    check (access_token_ttl_seconds between 60 and 3600)
);

create index if not exists projects_owner_idx on projects(owner_id);

-- Control-plane events for the System log tab: failed tokens, settings
-- changes, onboarding, logins. Customer-facing client/token activity stays in
-- the customer's patiom.audit table.
create table if not exists events (
  id integer primary key autoincrement,
  owner_id text,
  project_ref text,
  event text not null,
  actor text,
  client_id text,
  detail text,
  created_at text not null
);

create index if not exists events_project_time_idx
  on events(project_ref, created_at desc);
create index if not exists events_owner_time_idx
  on events(owner_id, created_at desc);

-- Sessions will move here from KV in a later phase. Kept in the schema so the
-- migration is ready when the portal switches.
create table if not exists sessions (
  id text primary key,
  owner_id text not null,
  access_token text not null,
  refresh_token text not null,
  access_expires_at text not null,
  expires_at text not null,
  created_at text not null
);

create index if not exists sessions_expires_idx on sessions(expires_at);
