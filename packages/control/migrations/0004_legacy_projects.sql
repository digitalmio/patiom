-- Existing projects were created before Patiom had its own login. Mark their
-- current owner id as legacy so the first Better Auth user who connects the
-- matching Supabase organization can adopt the project (and its clients).
update projects
set legacy_owner_id = owner_id
where connection_id is null and legacy_owner_id is null;
