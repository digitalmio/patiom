# Patiom schema

`sql/0001_patiom.sql` installs the data plane in a Supabase project.
`sql/0002_owner_ids.sql` lets Patiom platform owners (UUIDs) own clients
without requiring an `auth.users` row in the customer project.

## Apply

Any of:

```sh
pnpm schema:apply
```

For an existing install created before the `patiom` rename, order matters:

```sh
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0003_patiom_schema.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0001_patiom.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0002_owner_ids.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0004_drop_zelko_aliases.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0005_client_usage.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0006_audit_events.sql
```

`0003` renames `zelko` to `patiom` in place, preserving rows and the pepper.
It also creates temporary `public.zelko_*` aliases so the old API keeps
working during the deploy. After the API and dashboard use `patiom_*`, drop
them with `0004_drop_zelko_aliases.sql`.

The scripts are idempotent (`create table if not exists`, `create or replace`,
explicit drops before function creation). They create the `patiom` schema and
require `pgcrypto`.

## Tables

- `patiom.clients` — id, user_id (UUID, no FK), email, name, secret_hash,
  secret_prefix, scopes, use_count, timestamps, revoked_at.
- `patiom.audit` — create/revoke/rotate and `token_issued` events.
- `patiom.settings` — HMAC pepper (generated once).
- `patiom.schema_version`.

No table grants for `anon`/`authenticated`. All access is through RPCs.

## RPCs

PostgREST only exposes the `public` schema by default, so the API calls thin
`public.patiom_*` wrappers. The implementation lives in `patiom.*`.

| Public RPC | Caller | Purpose |
|---|---|---|
| `public.patiom_create_client(p_name, p_scopes, p_email)` | authenticated | Creates a client owned by `auth.uid()`; returns the secret once |
| `public.patiom_list_clients()` | authenticated | Metadata for the caller's clients |
| `public.patiom_revoke_client(p_id)` | authenticated | Revokes one of the caller's clients |
| `public.patiom_rotate_client(p_id)` | authenticated | Replaces the secret; returns it once |
| `public.patiom_verify_client(p_client_id, p_client_secret)` | anon/authenticated | Verifies a client secret for the issuer; increments `use_count`, writes `token_issued`, returns `{user_id,email,scopes,use_count}` or null |
| `public.patiom_token_stats(p_days)` | authenticated | Daily token counts, active clients, last issuance, top clients for the caller's clients |
| `public.patiom_audit_events(p_limit, p_before, p_event)` | authenticated | Paginated client/token audit events for the Logs page |

The `patiom.*` functions are the internal implementation and are not exposed
directly.

`verify_client` is intentionally callable without a user JWT: the machine client
only has its client credentials. The secret is 256 bits of entropy and hashed
with an HMAC pepper. The issuer rate-limits the token endpoint.

## Smoke test

```sh
pnpm schema:smoke
```

Creates a test `auth.users` row, creates a client, verifies it, checks user
isolation, rotates, revokes, and cleans up. It requires `SUPABASE_DB_URL`.

The dashboard uses platform account UUIDs as `user_id`, so the foreign key to
`auth.users` is intentionally absent. The smoke test still uses an auth user
for the legacy admin-API path.

## RLS example

See [docs/supabase-setup.md](../../docs/supabase-setup.md).
