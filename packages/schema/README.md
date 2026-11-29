# Patiom schema

`sql/0001_zelko.sql` installs the data plane in a Supabase project.

## Apply

Any of:

```sh
pnpm schema:apply
```

```sh
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f packages/schema/sql/0001_zelko.sql
```

```sh
supabase db push
```

The script is idempotent (`create table if not exists`, `create or replace`,
explicit drops before function creation). It creates the `zelko` schema and
requires `pgcrypto`.

## Tables

- `zelko.clients` — id, user_id (FK to `auth.users`), email, name, secret_hash,
  secret_prefix, scopes, timestamps, revoked_at.
- `zelko.audit` — create/revoke/rotate events.
- `zelko.settings` — HMAC pepper (generated once).
- `zelko.schema_version`.

No table grants for `anon`/`authenticated`. All access is through RPCs.

## RPCs

PostgREST only exposes the `public` schema by default, so the API calls thin
`public.zelko_*` wrappers. The implementation lives in `zelko.*`.

| Public RPC | Caller | Purpose |
|---|---|---|
| `public.zelko_create_client(p_name, p_scopes)` | authenticated | Creates a client owned by `auth.uid()`; returns the secret once |
| `public.zelko_list_clients()` | authenticated | Metadata for the caller's clients |
| `public.zelko_revoke_client(p_id)` | authenticated | Revokes one of the caller's clients |
| `public.zelko_rotate_client(p_id)` | authenticated | Replaces the secret; returns it once |
| `public.zelko_verify_client(p_client_id, p_client_secret)` | anon/authenticated | Verifies a client secret for the issuer; returns `{user_id,email,scopes}` or null |

The `zelko.*` functions are the internal implementation and are not exposed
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

## RLS example

See [docs/supabase-setup.md](../../docs/supabase-setup.md).
