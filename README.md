# Patiom

M2M client credentials for Supabase apps.

Patiom issues short-lived ES256 JWTs that Supabase trusts through
[Third-Party Auth](https://supabase.com/docs/guides/auth/third-party/overview).
The data plane lives in the customer's Supabase project; Patiom never opens a
Postgres connection and never stores customer client secrets.

```
Owner → app.patiom.dev
  Continue with Supabase → onboard project → add OIDC issuer

App control panel → api.patiom.dev/v1/clients
  Authorization: Bearer <Supabase user JWT>
  → validates project JWKS
  → RPC zelko.create_client as that user
  → returns client_id + client_secret once

Machine client → <ref>.patiom.dev/oauth/token
  grant_type=client_credentials
  → RPC zelko.verify_client via Supabase Data API
  → ES256 JWT: sub=<Supabase user UUID>, role=authenticated,
    tenant_id=<ref>, client_id, scopes, exp=15m
  → client calls Supabase directly with apikey + JWT
  → Supabase verifies via JWKS, RLS applies
```

No proxy. No end-user dashboard. No direct database connection from the API.

## Status

Implemented and locally verified:

- ES256 key generation, JWKS, OIDC discovery
- `POST /oauth/token` with `client_credentials`
- Admin API: create/list/revoke/rotate clients, authenticated by the customer's
  Supabase user JWT
- `zelko` schema + security-definer RPCs in the customer's Supabase project
- Schema smoke test against the real Supabase project (pooler)
- **Real Supabase PostgREST `verify_client`** with the project publishable key
- **Real Supabase user JWT → admin API** (JWKS verification + `create_client`)
- **Full end-to-end M2M flow verified**: Supabase accepted a Patiom JWT through
  Custom OIDC, RLS returned the test row, and a token with only `read:orders`
  returned `[]` because the policy requires `read:items`
- **Production admin API verified** at `https://api.patiom.dev` with a real
  Supabase user JWT
- Local JSON store, Cloudflare KV store, Workers entry point, Wrangler config
- TypeScript SDK
- 17 unit tests, schema smoke test

Pending:

- Owner dashboard and Management API OAuth onboarding
- Billing, custom scopes, MCP tool policies
- Stripe billing
- Custom scopes and MCP tool policies
- D1/KV control-plane sessions and production seeding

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
  -H 'content-type: application/x-www-form-urlencoded' \
  --data 'grant_type=client_credentials&scope=read:items' \
  http://127.0.0.1:8787/oauth/token
```

The response contains a short-lived JWT. `pnpm test` verifies the same flow
with an injected fake Supabase RPC.

## Real Supabase setup

1. Deploy the API on `patiom.dev` (see below) so the issuer is HTTPS.
2. Add `https://<project-ref>.patiom.dev` in Supabase:
   **Authentication → Sign In / Providers → Third-Party Auth → Add provider →
   Custom OIDC**.
3. Ensure the project uses **asymmetric JWT signing keys** (ES256/RS256). The
   admin API rejects legacy HS256 projects.
4. Copy the publishable key into `.env.local` (or use `pnpm onboard`).
5. Create a client and call Supabase with `apikey` + `Authorization: Bearer`.

See [docs/supabase-setup.md](docs/supabase-setup.md) for RLS examples and
troubleshooting. See [docs/morning.md](docs/morning.md) for the exact next
steps, including the publishable key and Cloudflare deploy.

## Onboarding script (PAT fallback)

The dashboard will use Supabase Management API OAuth. Until then, a scoped
personal access token can install the schema, add the OIDC provider, and fetch
the publishable key:

```sh
# .env.local
SUPABASE_ACCESS_TOKEN=sbp_...
ISSUER_URL=https://your-project-ref.patiom.dev

pnpm onboard
```

The token needs `database:write`, `auth:write`, and `secrets:read`. If your
OAuth app can do these, the same calls become the dashboard flow.

## Deploy to Cloudflare Workers

```sh
cd apps/api
pnpm exec wrangler kv namespace create PROJECTS
```

Put the returned id into `wrangler.jsonc`, then:

```sh
pnpm exec wrangler secret put SIGNING_KEY_JWK
pnpm exec wrangler deploy
```

DNS: the production Worker uses explicit custom domains for the POC
(`api.patiom.dev`, the project issuer, and the same on `patiom.run`). Routes for
`*.patiom.dev/*` and `*.patiom.run/*` are ready for future tenants.

For zero-touch future tenants, add one proxied wildcard A record (`*` →
`192.0.2.1`) in the `patiom.run` zone; the route then covers every
`<ref>.patiom.run` without per-project custom domains. `patiom.run` still needs
its edge certificate to finish provisioning before HTTPS works; `patiom.dev`
remains the verified canonical issuer until then.

Cloudflare Universal SSL covers one-level wildcards. If you want
`<ref>.auth.<domain>`, you need a certificate for that second-level wildcard.

Seed the KV project entry:

```sh
pnpm exec wrangler kv key put --binding PROJECTS \
  "project:<ref>" \
  '{"ref":"<ref>","supabaseUrl":"https://<ref>.supabase.co","publishableKey":"sb_publishable_...","issuerBase":"patiom.dev","status":"ready","createdAt":"..."}' \
  --remote
```

## Security model

- ES256 private key lives in a Worker secret, never in Postgres.
- Access JWTs are 15 minutes; Supabase caches JWKS, so short TTLs bound damage.
- Only the publishable key is sent to Supabase. No service-role key is stored.
- Client secrets are generated and hashed inside the customer's Supabase
  project; Patiom never stores them.
- `zelko.verify_client` is callable by `anon`; the client secret is the
  credential. High-entropy secrets plus the token endpoint rate limit protect
  it. A per-tenant shared secret or Edge Function is the hardening step.
- `sub` is the Supabase user UUID, so `auth.uid()` works. Custom claims drive
  `auth.jwt()` policies.
- The admin API trusts only the customer's Supabase Auth JWTs verified against
  the project JWKS.

## Data ownership

The customer's Supabase project is the source of truth for the `zelko` schema.
They have root access to it. Patiom's control plane owns the owner account,
project registry, OAuth refresh token, billing, and aggregated usage.

If legal ownership or tamper resistance becomes a requirement, add encrypted
replication or envelope encryption. Do not pretend the customer's database is
exclusive.

## Repo layout

```
apps/api             Hono API + issuer + Worker entry
packages/core        ES256 keys, JWT claims, scopes, IDs
packages/schema      SQL migration and security-definer RPCs
packages/sdk         TypeScript admin SDK
scripts              keygen, schema apply/smoke, seed, mock Supabase, onboarding
docs                 Supabase setup notes
```

## Roadmap

1. Deploy and verify against a real Supabase project.
2. Owner dashboard: Continue with Supabase (Management API OAuth), project
   onboarding, billing, stats.
3. Stripe plans and usage gating.
4. Custom scopes and MCP tool policies.
5. D1 for sessions/usage and optional custom domains.
