-- Supabase Management OAuth connections are separate from the Patiom login.
-- One Patiom user can link multiple Supabase organizations.

create table if not exists connections (
  id text primary key,
  owner_id text not null,
  org_slug text not null,
  access_token text not null,
  refresh_token text not null,
  access_expires_at text not null,
  scopes text,
  created_at text not null,
  updated_at text not null
);

create unique index if not exists connections_owner_org_idx
  on connections(owner_id, org_slug);
create index if not exists connections_owner_idx
  on connections(owner_id);

alter table projects add column connection_id text;
create index if not exists projects_connection_idx
  on projects(connection_id);
