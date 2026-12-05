# Architecture

## Planes

**Owner dashboard (Cloudflare Workers, TanStack Start)**

- `app.patiom.dev` — owner console.
- Better Auth login (email OTP + GitHub) with sessions in D1.
- Supabase Management API OAuth (authorization code + PKCE) as a separate
  connect step; Management tokens live in D1 `connections`, server-side only.
- Onboarding and client CRUD through the Management API; no Postgres
  connection, no service-role key.
- Settings page for per-project token lifetime; Logs page for audit activity.

**Issuer / API (Cloudflare Workers, Hono)**

- `api.patiom.run` — admin API for the app's control panel.
- `<ref>.patiom.run` — per-project OIDC issuer.
  - `/.well-known/openid-configuration`
  - `/.well-known/jwks.json`
  - `/oauth/token` (`client_credentials`)
- `SIGNING_KEY_JWK` is an ES256 private key in a Worker secret.
- Control-plane store: D1 in production, JSON locally. Holds Patiom users and
  sessions, Supabase connections, project records, and control-plane events.
- A 60-second KV entry caches `project:<ref>` for the token endpoint. D1 is the
  source of truth.
- D1 is only reachable through the Worker binding: no PostgREST, no Data API,
  no service-role key.
- No Postgres connection from the Worker.

**Data plane (customer's Supabase project)**

- `patiom` schema: clients, settings, audit, schema version.
- Security-definer RPCs:
  - `public.patiom_create_client(name, scopes, email, subject_user_id)` —
    `auth.uid()` for management, explicit subject for dashboard clients
  - `public.patiom_list_clients()`
  - `public.patiom_revoke_client(id)`
  - `public.patiom_rotate_client(id)`
  - `public.patiom_verify_client(id, secret)` — `anon`-callable
  - `public.patiom_token_stats(days)` — authenticated owner
  - `public.patiom_audit_events(limit, before, event)` — authenticated owner
- All API operations go through PostgREST over HTTPS with either the user's
  Supabase JWT (admin operations) or the project's publishable key (token
  verification).
- No service-role key in Patiom. No direct DB connection.

## Flows

### Owner onboarding

1. Log in with email OTP or GitHub (Better Auth + D1).
2. Connect a Supabase organization (Management API OAuth), then
   `GET /v1/projects` with that connection's token.
3. Install `0003_patiom_schema.sql`, `0001_patiom.sql`, `0002_owner_ids.sql`, `0004_drop_zelko_aliases.sql`, `0005_client_usage.sql`, `0006_audit_events.sql`, and `0007_client_subject_user.sql` via Management API SQL. `0003` renames an existing `zelko` schema in place.
4. Add `https://<ref>.patiom.run` via Management API third-party auth.
5. Fetch the publishable key.
6. Register the project in Patiom's control plane.

The same steps are available as `pnpm onboard` with a scoped PAT.

### Dashboard client CRUD

1. The dashboard sends one Management API SQL statement.
2. A `MATERIALIZED` CTE sets `request.jwt.claims` to the Patiom user UUID and
   `role=authenticated` so the dashboard can manage that user's clients.
3. The statement calls the existing `public.patiom_*` RPC with an explicit
   `subject_user_id` for new dashboard clients.
4. `patiom.clients.user_id` stays the Patiom management owner;
   `subject_user_id` is the Supabase Auth user the token acts as. Client rows
   and hashes stay in the customer's database; the secret is returned once and
   never stored.
5. `0002_owner_ids.sql` removed the `auth.users` foreign key for the management
   owner. `0007_client_subject_user.sql` adds the real user subject.

### End-user client creation (optional admin API)

1. The app's control panel calls `POST /v1/clients` with the signed-in user's
   Supabase access token.
2. Patiom decodes `iss`, resolves `<ref>`, checks the project is `ready`.
3. Patiom verifies the JWT against the project JWKS.
4. Patiom calls Supabase `RPC public.patiom_create_client` with the same user JWT and
   the project's publishable key.
5. Supabase RLS/`auth.uid()` binds the client to that user.
6. Patiom returns the client secret once.

### Usage stats

1. `patiom.verify_client` increments `use_count`, updates `last_used_at`, and
   inserts a `token_issued` row into `patiom.audit`.
2. The owner's dashboard reads `public.patiom_token_stats(days)` through the
   Management API SQL layer. The function aggregates the caller's audit rows.
3. The home aggregates per-project stats in parallel. There is no central event
   store; the customer's database remains the source of truth.
4. Token events are audit rows; `use_count` is the durable counter. Old audit
   rows can be pruned without losing totals.

### Machine token

1. Client calls `POST https://<ref>.patiom.run/oauth/token` with client
   credentials.
2. Patiom calls Supabase `RPC public.patiom_verify_client` with the publishable key.
3. The RPC returns `{ user_id, email, scopes, use_count }` or null.
4. Patiom mints an ES256 JWT with the project's configured lifetime (default 15 minutes):
   - `iss` = issuer host
   - `aud` = `authenticated`
   - `sub` = the assigned Supabase Auth user UUID (`auth.users.id`)
   - `role` = `authenticated`
   - `tenant_id` = project ref
   - `client_id`, `credential_type`, `scopes`, `scope`, `email`
5. Client calls Supabase directly with `apikey` + `Authorization: Bearer`.
6. Supabase verifies via JWKS and RLS applies.

### Settings and logs

1. The project owner sets `access_token_ttl_seconds` (60–3600, default 900) on
   the Settings page.
2. The portal writes the project record to D1 and warms the KV cache.
3. New tokens use the value; existing tokens keep their original expiry.
4. The Logs page reads `patiom.audit` through `patiom_audit_events`, scoped to
   the owner's `auth.uid()`.

## Why this shape

- **No proxy**: Supabase already verifies JWTs; adding a proxy adds latency,
  availability risk, and a place to leak data.
- **No direct DB**: Workers + poolers + per-tenant credentials are an
  operational tax. PostgREST is the API.
- **Data plane in the customer's project**: residency, no key material in
  Patiom, customer ownership, easy audit.
- **M2M only**: Supabase already has user-delegated OAuth 2.1/MCP. The missing
  piece is `client_credentials`, per-customer keys, and custom scopes.
- **Short-lived JWTs**: Supabase caches JWKS and has no token denylist. Long
  lived JWTs cannot be revoked per credential.

## Known trade-offs

- `verify_client` is exposed to `anon`; the client secret is the credential.
  Rate-limit the token endpoint. Hardening: per-tenant shared secret or an Edge
  Function in front of the RPC.
- Management API SQL is experimental and rate-limited. It is used for setup
  and owner-initiated client CRUD, not for the token endpoint.
- The customer's `patiom.clients` rows can outlive a project auth user because
  `user_id` no longer references `auth.users`. Revocation is explicit.
- Supabase JWKS cache means key rotation has a propagation delay (up to ~30
  minutes). Token TTL defaults to 15 minutes and is configurable per project from
  1 minute to 1 hour. Longer TTLs increase the blast radius of a stolen token.
- The `PROJECTS` KV cache is eventually consistent; a TTL change can take up to
  60 seconds to reach the token endpoint in another colo.
- `sub` must be a UUID for `auth.uid()`. Use `auth.jwt()->>'sub'` otherwise.
- No per-API-call analytics without a proxy. Stats are token issuance only.
- The customer has root on the `patiom` schema. Legal ownership needs contracts
  or encrypted replication.
