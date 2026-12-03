# Morning checklist

## What I did

- Scaffolded the Patiom monorepo in `~/dev/patiom-supabase`.
- Reused Zelko's crypto/ID patterns; ES256 issuer only.
- Built the Hono API:
  - OIDC discovery + JWKS
  - `POST /oauth/token` (`client_credentials`)
  - `POST/GET/DELETE /v1/clients`, `POST /v1/clients/:id/rotate`
  - Supabase user JWT verification via project JWKS
- Installed the `patiom` schema in `rtmsptglfwpozzozqthg` via the Frankfurt
  pooler.
- Added `patiom.create_client`, `list_clients`, `revoke_client`,
  `rotate_client`, `verify_client` with RLS/isolation.
- Verified the schema with `pnpm schema:smoke` (create → verify → rotate →
  revoke → cleanup).
- Verified the full token endpoint locally against a mock Supabase RPC.
- Added SDK, README, Supabase setup docs, architecture docs, CI.
- 38 tests pass; `pnpm check` passes.
- **Publishable key is set.** Real Supabase PostgREST `verify_client` works; a
  real Supabase user JWT passed admin auth and created a client; a real RLS test
  table exists.

**The MVP thesis is now verified end-to-end.** The issuer is live on HTTPS,
Supabase trusts it via Custom OIDC, and RLS sees the Patiom claims:

```text
GET /.well-known/jwks.json → 200
POST /oauth/token           → 200, ES256 JWT
GET /rest/v1/patiom_e2e_items with JWT → 200
[{"id":"...","tenant_id":"rtmsptglfwpozzozqthg","name":"Hello from Patiom"}]

same client, scope=read:orders → 200 []
```

Production admin API also works with a real Supabase user JWT:

```text
GET  https://api.patiom.run/v1/clients → 200
POST https://api.patiom.run/v1/clients → 201
```

## What I need from you

### 1. Supabase publishable key — done

`SUPABASE_PUBLISHABLE_KEY` is set in `.env.local`, and the real PostgREST RPC
path has been verified.

### 2. Deploy the issuer — done

The Worker is deployed, `SIGNING_KEY_JWK` is set, the KV namespace is bound
and seeded, and these custom domains are attached to `patiom-api`:

```
api.patiom.run
rtmsptglfwpozzozqthg.patiom.run
```

`patiom.run` is now live with a proxied wildcard A record (`*` → `192.0.2.1`),
so every future `<ref>.patiom.run` works without per-project custom domains.
`api.patiom.run` is the admin API; `patiom.dev` remains a working alias.

```sh
pnpm issuer:check https://rtmsptglfwpozzozqthg.patiom.run
```

Verified end-to-end on `.run`:

```text
discovery → 200
token     → 200
RLS query → 200 [Hello from Patiom]
admin API → 200
```

### 3. Add the OIDC provider in Supabase — done

Custom OIDC provider:

```
https://rtmsptglfwpozzozqthg.patiom.run
```

The project uses asymmetric signing keys. Supabase now accepts Patiom JWTs.

### 4. Create a Supabase OAuth app for the owner dashboard — done

The OAuth app is configured, its client id/secret are Worker secrets, and the
dashboard is live at `https://app.patiom.dev`.

Registered redirect (the connect step, not login):

```
https://app.patiom.dev/auth/connect/callback
http://localhost:8788/auth/connect/callback
```

Scopes used by the dashboard:

- projects:read (do **not** grant projects:write)
- database:write
- auth:write
- auth:read (optional)
- secrets:read (optional; otherwise paste the publishable key)

The owner logs in with email OTP or GitHub, connects a Supabase organization,
picks a project, and Patiom installs the schema, adds the Custom OIDC provider,
reads the publishable key, and shows the client manager. See [dashboard.md](dashboard.md).

If OAuth cannot get `database:write`/`auth:write`, use `pnpm onboard` with a
scoped PAT instead.

### 5. Try the dashboard — next

Open `https://app.patiom.dev/login` and use email OTP or GitHub, then
click **Connect project**, review the permissions, and approve the Supabase
organization.

Expected first run:

1. The project list shows `rtmsptglfwpozzozqthg`.
2. Opening it claims the POC record for your Patiom user and moves the two
   legacy clients to the derived owner UUID.
3. The clients page lists them and lets you create, rotate, and revoke.
4. Integration shows the issuer, JWKS, RLS example, and token/REST curls.

If you see a 403, update the OAuth app scopes (Projects read, Database write,
Auth write; Secrets read optional), then sign out and re-authorize. If the
clients page fails while the rest of the app works, `database:write` is missing.

The dashboard uses the Management API for owner actions. Client rows, hashes,
and secrets still live only in the customer project.

Public docs are at `https://patiom.dev/docs` (also `/docs` on the dashboard).
They cover the token endpoint, RLS, API reference, security, and self-hosting.

## Optional: automate onboarding with a PAT

```sh
# .env.local
SUPABASE_ACCESS_TOKEN=sbp_...
ISSUER_URL=https://rtmsptglfwpozzozqthg.patiom.run

pnpm onboard
```

It runs the schema, adds the third-party auth provider, fetches the publishable
key, and registers the project locally.

## Test the real path

```sh
pnpm dev
```

Create a real Supabase user, then create a client with their JWT:

```sh
curl https://api.patiom.run/v1/clients \
  -H "Authorization: Bearer $SUPABASE_USER_JWT" \
  -H "content-type: application/json" \
  -d '{"name":"Production","scopes":["read:items"]}'
```

Get a token:

```sh
curl https://rtmsptglfwpozzozqthg.patiom.run/oauth/token \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=client_credentials \
  -d scope=read:items
```

Call Supabase with the `apikey` + bearer token and verify RLS.

## Decisions still open

- Billing: defer Stripe until 3 design partners; keep a manual `status/plan`
  flag for now.
- Design partners: validate the real onboarding flow with three teams before
  adding billing or more credential types.
- Data ownership: customer DB is the source of truth; control plane owns
  owner/project/billing/OAuth token. If you need legal ownership or tamper
  resistance, add encryption/replication later.
- Open-source boundary: schema + SDK + CLI MIT/Apache; hosted API/dashboard
  proprietary. The repo is currently private/unpublished.

## Notes

- The data-plane schema is `patiom` (renamed in place from the original
  `zelko` schema by `0003_patiom_schema.sql`). Client rows and the HMAC pepper
  were preserved.
- The dashboard lands on a Projects home. Connect projects there; the picker is
  a dialog on the home, and `/onboarding` redirects to `/`.
- Control-plane project records live in D1 (`CONTROL_DB`). KV `PROJECTS` is a
  60-second cache. Better Auth users and sessions live in D1; Supabase connections live in D1 too.
- Project Settings has the M2M access token lifetime (default 900s, 60–3600s).
  Logs reads `patiom.audit`; Analytics reads `patiom_token_stats`.
- `patiom.run` is the canonical runtime domain: `api.patiom.run`,
  `<ref>.patiom.run`, wildcard DNS, and a verified issuer. `patiom.dev` remains
  a working alias and hosts the dashboard/marketing.
- Cloudflare Universal SSL covers `*.patiom.run` (one level). If you want
  `<ref>.auth.patiom.run`, you need a second-level wildcard certificate.
- `.env.local`, `apps/portal/.dev.vars`, and `.data/` are gitignored. The DB
  password is not committed.
- The API never connects to Postgres. The schema smoke/onboarding scripts do,
  from your machine only. The dashboard uses the Supabase Management API over
  HTTPS, not a Postgres connection.
- `app.patiom.dev` is the owner dashboard. The API Worker no longer owns
  `*.patiom.dev/*` (that route swallowed the dashboard); future tenant issuers
  use `*.patiom.run/*`.
- The dashboard sets `request.jwt.claims` for the platform owner and calls the
  existing `patiom_*` RPCs through the Management API SQL endpoint. Client
  secrets stay in the customer database and are shown once.
- `verify_client` is exposed to `anon`; the client secret is high entropy and
  the token endpoint is rate-limited. Hardening later: per-tenant shared secret
  or Edge Function.
