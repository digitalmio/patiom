-- Rename the original `zelko` data plane to `patiom`, in place.
--
-- Existing rows (including the HMAC pepper in patiom.settings) are preserved,
-- so client secrets, schemas, and policies keep working. The public
-- The public `zelko_*` RPCs are no longer recreated. Deploy the API/dashboard
-- against the new `patiom_*` names, then run 0004_drop_zelko_aliases.sql to
-- remove any old aliases left on a previously migrated project.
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

do $version$
begin
  if to_regclass('patiom.schema_version') is not null then
    insert into patiom.schema_version (version) values (3) on conflict do nothing;
  end if;
end
$version$;
