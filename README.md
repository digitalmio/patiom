# Patiom

M2M client credentials for Supabase apps.

- **Docs:** https://patiom.dev/docs
- **Dashboard:** https://app.patiom.dev
- **API:** https://api.patiom.run

Patiom issues short-lived ES256 JWTs that Supabase trusts through
[Third-Party Auth](https://supabase.com/docs/guides/auth/third-party/overview).
The data plane lives in the customer's Supabase project; Patiom never opens a
Postgres connection and never stores customer client secrets.

```
Owner → app.patiom.dev
  Email OTP / GitHub login → connect Supabase org (Management OAuth)
  → onboard project (schema + OIDC issuer)
  → create/rotate/revoke machine clients
  → client rows and hashes stay in the customer's Supabase database

App control panel (optional) → api.patiom.run/v1/clients
  Authorization: Bearer <Supabase user JWT>
  → validates project JWKS
  → RPC patiom.create_client as that user
  → returns client_id + client_secret once

Machine client → <ref>.patiom.run/oauth/token
  grant_type=client_credentials
  → RPC patiom.verify_client via Supabase Data API
  → ES256 JWT: sub=<UUID owner>, role=authenticated,
    tenant_id=<ref>, client_id, scopes, exp=<project TTL>
  → client calls Supabase directly with apikey + JWT
  → Supabase verifies via JWKS, RLS applies
```

No proxy. No end-user dashboard. No direct database connection from the API.

## Dashboard flow

1. Sign in at `app.patiom.dev` with email or GitHub, then connect Supabase.
2. Land on the **Projects** home. With nothing connected, it explains what
   Patiom will install and offers **Connect project**.
3. Pick a Supabase project. Patiom installs the `patiom` schema, adds the
   Custom OIDC provider, and connects the publishable key.
4. Open the project, create an API client, and exchange it for a token.

The projects home is the single place. **Connect project** always opens the
picker dialog, even when every Supabase project is already connected. The old
`/onboarding` URL redirects to the home.

## Status

Implemented and locally verified:

- ES256 key generation, JWKS, OIDC discovery
- `POST /oauth/token` with `client_credentials`
- Admin API: create/list/revoke/rotate clients, authenticated by the customer's
  Supabase user JWT
- `patiom` schema + security-definer RPCs in the customer's Supabase project
- Schema smoke test against the real Supabase project (pooler)
- **Real Supabase PostgREST `verify_client`** with the project publishable key
- **Real Supabase user JWT → admin API** (JWKS verification + `create_client`)
- **Full end-to-end M2M flow verified**: Supabase accepted a Patiom JWT through
  Custom OIDC, RLS returned the test row, and a token with only `read:orders`
  returned `[]` because the policy requires `read:items`
- **Production admin API verified** at `https://api.patiom.run` with a real
  Supabase user JWT
- **Owner dashboard** at `https://app.patiom.dev`: email OTP / GitHub login
  (Better Auth + D1), Supabase Management connections, project onboarding,
  client CRUD, integration snippets, billing placeholder
- **Public documentation** at `https://patiom.dev/docs`: getting started, token
  endpoint, RLS, API reference, security, self-hosting, troubleshooting
- **Usage analytics**: per-client `use_count`, `token_issued` audit events,
  dashboard usage panels/charts, and a Logs page from `patiom.audit`
- **D1 control plane** for users, sessions, Supabase connections, projects, and
  events, with a 60-second KV cache for the token endpoint
- **Configurable M2M token TTL** per project (60–3600s, default 900) with a
  Settings page
- **Zero-touch `.run` onboarding**: wildcard DNS + route, no per-project custom
  domains
- **In-place `zelko` → `patiom` migration**, preserving client rows and secrets
- Local JSON store, D1 control plane, KV cache, Workers entry point, Wrangler config
- TypeScript SDK
- 38 unit tests, schema smoke test

Pending:

- Billing (Stripe) and usage metering
- Custom domains
- Custom scopes and MCP tool policies

## Quickstart

Prerequisites: Node 24, pnpm 10, a Supabase project.

```sh
pnpm install
pnpm keygen
```

Paste the printed `SIGNING_KEY_JWK=...` line into `.env.local`, then:

```sh
# .env.local
BASE_DOMAIN=localhost
SUPABASE_REF=your-project-ref
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_DB_URL=postgresql://postgres.your-project-ref:password@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require
```

Apply and verify the data plane:

```sh
pnpm schema:apply
pnpm schema:smoke
```

Register the project locally and run the API:

```sh
pnpm seed
pnpm dev
```

The API listens on `http://localhost:8787`:

```sh
curl -H 'Host: your-project-ref.localhost' \
  http://127.0.0.1:8787/.well-known/openid-configuration

curl -H 'Host: your-project-ref.localhost' \
  http://127.0.0.1:8787/.well-known/jwks.json
```

## Local end-to-end test without Supabase

The API talks to Supabase over HTTP. A mock RPC server lets you exercise the
whole token flow without a publishable key:

```sh
pnpm mock:supabase
```

In another terminal:

```sh
SUPABASE_REF=demo \
SUPABASE_URL=http://127.0.0.1:9999 \
SUPABASE_PUBLISHABLE_KEY=pk_test \
ISSUER_BASE=localhost \
pnpm seed

# restart `pnpm dev` so the JSON store reloads
curl -u cli_test:secret \
  -H 'Host: demo.localhost' \
  --data 'grant_type=client_credentials&scope=read:items' \
  http://127.0.0.1:8787/oauth/token
```

The response contains a short-lived JWT. `pnpm test` verifies the same flow
with an injected fake Supabase RPC.

## Real Supabase setup

1. Deploy the API on `patiom.run` (see below) so the issuer is HTTPS.
2. Add `https://<project-ref>.patiom.run` in Supabase:
   **Authentication → Sign In / Providers → Third-Party Auth → Add provider →
   Custom OIDC**.
3. Ensure the project uses **asymmetric JWT signing keys** (ES256/RS256). The
   admin API rejects legacy HS256 projects.
4. Copy the publishable key into `.env.local` (or use `pnpm onboard`).
5. Create a client and call Supabase with `apikey` + `Authorization: Bearer`.

See [docs/supabase-setup.md](docs/supabase-setup.md) for RLS examples and
troubleshooting. See [docs/dashboard.md](docs/dashboard.md) for the owner
console, Better Auth login, Management API connections, and client CRUD. See
[docs/morning.md](docs/morning.md) for the exact next steps, including the
publishable key and Cloudflare deploy.

## Onboarding script (PAT fallback)

The dashboard uses Supabase Management API OAuth. For CI or recovery, a scoped
personal access token can install the schema, add the OIDC provider, and fetch
the publishable key:

```sh
# .env.local
SUPABASE_ACCESS_TOKEN=sbp_...
ISSUER_URL=https://your-project-ref.patiom.run

pnpm onboard
```

The token needs `database:write` and `auth:write`. `secrets:read` is optional:
without it, the dashboard asks you to paste the publishable key.

## Deploy to Cloudflare Workers

API:

```sh
cd apps/api
pnpm exec wrangler d1 create patiom-control
pnpm exec wrangler d1 migrations apply patiom-control --remote
pnpm exec wrangler kv namespace create PROJECTS
```

Put the D1 database id and KV namespace id into `wrangler.jsonc` (the same D1
id goes into `apps/portal/wrangler.jsonc`), then:

```sh
pnpm exec wrangler secret put SIGNING_KEY_JWK
pnpm exec wrangler deploy
```

Dashboard:

```sh
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_SECRET
pnpm --filter @patiom/portal exec wrangler secret put BETTER_AUTH_SECRET
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm --filter @patiom/portal run deploy
```

The dashboard also needs the `EMAIL` (`send_email`) binding and a verified
Cloudflare Email Service sending domain. See
[docs/dashboard.md](docs/dashboard.md) for the GitHub/Supabase OAuth callbacks,
email vars, and D1 migrations.

Use `run deploy`: bare `pnpm deploy` is pnpm's workspace deploy command. See
[docs/dashboard.md](docs/dashboard.md) for the OAuth app redirect URIs and
scopes.

Domains are split by purpose:

- `patiom.dev` and `app.patiom.dev` serve the docs and dashboard.
- `api.patiom.run` serves the admin API.
- `<ref>.patiom.run` serves each project issuer.

`patiom-api` only owns `*.patiom.run/*` and `api.patiom.run`. It must not own
`*.patiom.dev/*`, or it would swallow `app.patiom.dev`.

DNS: `patiom.run` is the canonical runtime domain. It has a proxied wildcard
record (`*` → `192.0.2.1`), so the `*.patiom.run/*` route covers every current
and future `<ref>.patiom.run` issuer without per-project custom domains.
`api.patiom.run` is the admin API. `patiom.dev` hosts the dashboard and
docs; it is not an API or issuer alias.

Cloudflare Universal SSL covers one-level wildcards. If you later want
`<ref>.auth.<domain>`, you need a certificate for that second-level wildcard.

Seed the D1 project row:

```sh
pnpm exec wrangler d1 execute patiom-control --remote --command \
  "insert into projects (ref, owner_id, supabase_url, publishable_key, issuer_base, status, created_at, access_token_ttl_seconds)
   values ('<ref>', '<owner-id>', 'https://<ref>.supabase.co', 'sb_publishable_...', 'patiom.run', 'ready', '<iso-date>', 900)
   on conflict(ref) do nothing;"
```

The `PROJECTS` KV namespace is a read-through cache; the API falls back to D1
on a cache miss. The dashboard writes both on onboarding and settings changes.

## Security model

- ES256 private key lives in a Worker secret, never in Postgres.
- Access JWTs are 15 minutes by default and configurable per project from 1 minute to 1 hour. Supabase caches JWKS, so short TTLs bound damage. Longer TTLs increase the blast radius; shortening is always safe.
- Only the publishable key is sent to Supabase. No service-role key is stored.
- Client secrets are generated and hashed inside the customer's Supabase
  project; Patiom never stores them.
- `patiom.verify_client` is callable by `anon`; the client secret is the
  credential. High-entropy secrets plus the token endpoint rate limit protect
  it. A per-tenant shared secret or Edge Function is the hardening step.
- `sub` is the Supabase Auth user the client is assigned to, so `auth.uid()`
  and existing user-level RLS keep working. Dashboard clients use the user
  selected by email; admin-API clients use the project user.
- The admin API trusts only the customer's Supabase Auth JWTs verified against
  the project JWKS.
- The dashboard stores Supabase Management access/refresh tokens in D1
  (`connections`), server-side only. It never requests or stores a service-role
  key, and it never persists a client secret after the one-time display.
- Dashboard client CRUD runs the existing security-definer RPCs through the
  Management API SQL endpoint with `request.jwt.claims` set to the owner id.
  The customer's database remains the source of truth.

## Data ownership

The customer's Supabase project is the source of truth for the `patiom` schema.
They have root access to it. Patiom's control plane owns the owner account,
project registry, OAuth refresh token, billing, and aggregated usage.

If legal ownership or tamper resistance becomes a requirement, add encrypted
replication or envelope encryption. Do not pretend the customer's database is
exclusive.

## Repo layout

```
apps/api             Hono API + issuer + admin API + Worker entry
apps/portal          Owner dashboard (TanStack Start + Workers)
packages/core        ES256 keys, JWT claims, scopes, IDs
packages/control     D1 control-plane migrations
packages/schema      SQL migrations and security-definer RPCs
packages/sdk         TypeScript admin SDK
scripts              keygen, schema apply/smoke, seed, mock Supabase, onboarding
docs                 Supabase setup, dashboard, architecture notes
```

## Roadmap

1. ~~Deploy and verify against a real Supabase project.~~
2. ~~Owner dashboard with email/GitHub login, Supabase connections, project
   onboarding, and client management.~~
3. Add three design partners and validate the onboarding flow with real users.
4. Stripe plans and usage gating.
5. Custom scopes and MCP tool policies.
6. Add usage/billing rollups and key rotation.
