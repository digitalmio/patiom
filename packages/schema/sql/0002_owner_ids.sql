-- Patiom owners are control-plane users, not necessarily users in the customer's
-- Supabase Auth project. Clients are still scoped by `user_id`, but the id is a
-- Patiom platform account id (a UUID) rather than an `auth.users` row.
--
-- Existing clients keep working: their user_id values are still valid UUIDs.
-- The RPCs only compare `user_id` to `auth.uid()`, which Patiom supplies when it
-- runs owner actions through the Management API.

alter table patiom.clients
  drop constraint if exists clients_user_id_fkey;

insert into patiom.schema_version (version) values (2) on conflict do nothing;
