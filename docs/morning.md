# Morning checklist

## What I did

- Scaffolded the Patiom monorepo in `~/dev/patiom-supabase`.
- Reused Zelko's crypto/ID patterns; ES256 issuer only.
- Built the Hono API:
  - OIDC discovery + JWKS
  - `POST /oauth/token` (`client_credentials`)
  - `POST/GET/DELETE /v1/clients`, `POST /v1/clients/:id/rotate`
  - Supabase user JWT verification via project JWKS
- Installed the `zelko` schema in `rtmsptglfwpozzozqthg` via the Frankfurt
  pooler.
- Added `zelko.create_client`, `list_clients`, `revoke_client`,
  `rotate_client`, `verify_client` with RLS/isolation.
- Verified the schema with `pnpm schema:smoke` (create → verify → rotate →
  revoke → cleanup).
- Verified the full token endpoint locally against a mock Supabase RPC.
- Added SDK, README, Supabase setup docs, architecture docs, CI.
- 17 tests pass; `pnpm check` passes.
- **Publishable key is set.** Real Supabase PostgREST `verify_client` works; a
  real Supabase user JWT passed admin auth and created a client; a real RLS test
  table exists.

The only remaining blocker is the **Custom OIDC provider**: the issuer is now
live on HTTPS at `https://rtmsptglfwpozzozqthg.patiom.dev`, but Supabase still
returns `PGRST301` until that issuer is added under Third-Party Auth.

## What I need from you

### 1. Supabase publishable key — done

`SUPABASE_PUBLISHABLE_KEY` is set in `.env.local`, and the real PostgREST RPC
path has been verified.

### 2. Deploy the issuer — done

The Worker is deployed, `SIGNING_KEY_JWK` is set, the KV namespace is bound
and seeded, and these custom domains are attached to `patiom-api`:

```
api.patiom.dev
rtmsptglfwpozzozqthg.patiom.dev
```

The generic `*.patiom.dev/*` route remains for future tenants; a wildcard DNS
record is only needed once you add more issuer subdomains.

Local DNS may still return `NXDOMAIN` because of ISP negative caching. Public
resolvers already see it:

```sh
dig @1.1.1.1 +short rtmsptglfwpozzozqthg.patiom.dev
```

Production Worker verified with `curl --resolve`:

```sh
curl --resolve rtmsptglfwpozzozqthg.patiom.dev:443:104.21.54.247 \
  https://rtmsptglfwpozzozqthg.patiom.dev/.well-known/openid-configuration
```

### 3. Add the OIDC provider in Supabase

Authentication → Sign In / Providers → Third-Party Auth → Add provider →
Custom OIDC:

```
https://rtmsptglfwpozzozqthg.patiom.dev
```

Also ensure the project uses asymmetric signing keys. The admin API requires it.

### 4. Create a Supabase OAuth app for the owner dashboard

Supabase Dashboard → Organization → OAuth Apps → Add application.

Suggested redirect:

```
https://app.patiom.dev/auth/callback
```

Scopes needed for the automated onboarding:

- projects: read/write
- database: write
- auth: write
- secrets: read

Save the client id/secret for the dashboard slice. If OAuth cannot get
`database:write`/`auth:write`, use `pnpm onboard` with a scoped PAT instead.

## Optional: automate onboarding with a PAT

```sh
# .env.local
SUPABASE_ACCESS_TOKEN=sbp_...
ISSUER_URL=https://rtmsptglfwpozzozqthg.patiom.dev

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
curl https://api.patiom.dev/v1/clients \
  -H "Authorization: Bearer $SUPABASE_USER_JWT" \
  -H "content-type: application/json" \
  -d '{"name":"Production","scopes":["read:items"]}'
```

Get a token:

```sh
curl https://rtmsptglfwpozzozqthg.patiom.dev/oauth/token \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=client_credentials \
  -d scope=read:items
```

Call Supabase with the `apikey` + bearer token and verify RLS.

## Decisions still open

- Owner dashboard: Continue with Supabase (Management OAuth) vs PAT fallback.
  My recommendation is Continue with Supabase as the primary owner login.
- Billing: defer Stripe until 3 design partners; keep a manual `status/plan`
  flag for now.
- Data ownership: customer DB is the source of truth; control plane owns
  owner/project/billing/OAuth token. If you need legal ownership or tamper
  resistance, add encryption/replication later.
- Open-source boundary: schema + SDK + CLI MIT/Apache; hosted API/dashboard
  proprietary. The repo is currently private/unpublished.

## Notes

- `patiom.dev` is on Cloudflare. `patiom.run` is on sslip/nip.io nameservers and
  has no A record; do not use it until it is moved to Cloudflare.
- Cloudflare Universal SSL covers `*.patiom.dev` (one level). If you want
  `<ref>.auth.patiom.dev`, you need a second-level wildcard certificate.
- `.env.local` and `.data/` are gitignored. The DB password is not committed.
- The API never connects to Postgres. The schema smoke/onboarding scripts do,
  from your machine only.
- `verify_client` is exposed to `anon`; the client secret is high entropy and
  the token endpoint is rate-limited. Hardening later: per-tenant shared secret
  or Edge Function.
