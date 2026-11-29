-- Optional cleanup after the API and dashboard have been deployed against the
-- new `patiom_*` RPCs. These aliases only exist for projects migrated from the
-- original `zelko` schema; fresh installs never create them.

drop function if exists public.zelko_create_client(text, text[]);
drop function if exists public.zelko_create_client(text, text[], text);
drop function if exists public.zelko_list_clients();
drop function if exists public.zelko_revoke_client(text);
drop function if exists public.zelko_rotate_client(text);
drop function if exists public.zelko_verify_client(text, text);
