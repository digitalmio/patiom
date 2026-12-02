# Owner dashboard

`apps/portal` is the owner console for Patiom. It runs on Cloudflare Workers
with TanStack Start, uses the same visual system as Zelko, and lives at
`https://app.patiom.dev`.

There is no end-user dashboard. Customers use their own control panels; this
dashboard is only for the person who connects a Supabase project and issues
machine credentials.

## Sign-in

The dashboard uses Supabase **Management API OAuth** (authorization code +
PKCE). It does not ask for a database password, a service-role key, or a
personal access token.

```
GET  /api/auth/start     → https://api.supabase.com/v1/oauth/authorize
GET  /auth/callback      → exchange code, read the org identity, create session
POST /api/auth/signout   → delete session
```

The session id is a random value in an `HttpOnly`, `SameSite=Lax` cookie. The
access and refresh tokens live in the `SESSIONS` KV namespace, keyed by that
id, and are refreshed when the access token is close to expiry. Tokens are
never sent to the browser.

## Supabase OAuth app

Create it under **Organization Settings → OAuth Apps**.

```
Name:          Patiom
Website:       https://patiom.dev
Redirect URIs: https://app.patiom.dev/auth/callback
               http://localhost:8788/auth/callback
Scopes:        projects:read
               database:write
               auth:write
               auth:read (optional; lets the dashboard skip a duplicate-provider POST)
               secrets:read (optional; reads the publishable key automatically)
```

The client id and secret are Worker secrets:

```sh
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_SECRET
```

## Bindings

`apps/portal/wrangler.jsonc` binds:

| Binding | Purpose |
|---|---|
| `CONTROL_DB` | D1 database: `owners`, `projects`, `events`, `sessions` (sessions move here next) |
| `PROJECTS` | 60-second read-through cache for `project:<ref>` records |
| `SESSIONS` | Dashboard OAuth sessions (temporary; D1 sessions next) |
| `DASHBOARD_URL` | Canonical dashboard origin |
| `ISSUER_BASE` | Runtime issuer base (`patiom.run`) |
| `API_BASE` | Admin API origin (`api.patiom.run`) |

Create D1 and apply the schema:

```sh
pnpm --filter @patiom/api exec wrangler d1 create patiom-control
pnpm --filter @patiom/api exec wrangler d1 migrations apply patiom-control --remote
```

Put the database id into both `apps/api/wrangler.jsonc` and
`apps/portal/wrangler.jsonc`. The `PROJECTS` KV namespace is only a cache now;
D1 is the source of truth. D1 has no PostgREST/Data API surface.

Create the sessions namespace once:

```sh
pnpm --filter @patiom/api exec wrangler kv namespace create PATIOM_SESSIONS
```

Put the id into `apps/portal/wrangler.jsonc`. Sessions move to D1 in a separate
step.

## Onboarding

When an owner clicks **Set up** on a project:

1. The portal verifies the project is visible to the OAuth grant.
2. It checks that `https://<ref>.<ISSUER_BASE>` serves OIDC discovery.
3. It runs `0003_patiom_schema.sql`, `0001_patiom.sql`,
   `0002_owner_ids.sql`, `0004_drop_zelko_aliases.sql`, and
   `0005_client_usage.sql` through `POST /v1/projects/{ref}/database/query`.
   `0003` renames an existing `zelko` schema in place and preserves data.
4. It adds `https://<ref>.<ISSUER_BASE>` as a Custom OIDC provider via
   `POST /v1/projects/{ref}/config/auth/third-party-auth`.
5. It reads the publishable key from `/v1/projects/{ref}/api-keys`.
6. It writes a `projects` row into D1 and warms the `project:<ref>` KV cache.

Each step is idempotent, so a failed run can be retried. The schema never
contains customer secrets; the publishable key is the only key copied into the
control plane.

## Settings and logs

- **Settings** at `/projects/<ref>/settings`: M2M access token lifetime,
  default 900 seconds, 60–3600. Custom domains will land here later.
- **Logs** at `/projects/<ref>/logs`: client lifecycle and token issuance from
  the customer's `patiom.audit` table. No secrets or token values.
- **Analytics** at `/projects/<ref>/analytics`: token usage, active clients,
  top clients, scopes.

## Client CRUD

The dashboard does not need a project user JWT. It uses the Management API SQL
endpoint and a single statement that sets the JWT claims before calling the
existing `public.patiom_*` RPC:

```sql
with cfg as materialized (
  select set_config('request.jwt.claims',
    '{"sub":"<platform-owner-uuid>","role":"authenticated"}', false) as claims
)
select q.*
from cfg
cross join lateral (
  select * from public.patiom_list_clients()
  where cfg.claims is not null
) q;
```

`auth.uid()` therefore returns the owner's **Supabase platform account id**.
`0002_owner_ids.sql` drops the old foreign key from `patiom.clients.user_id` to
`auth.users(id)` so these ids are valid owners. Projects migrated from the
original `zelko` schema keep temporary `public.zelko_*` aliases until
`0004_drop_zelko_aliases.sql` is applied after the deploy. Client rows, hashes, and
secrets still live only in the customer's database. The portal never stores a
client secret after the one-time display.

Clients created by the older admin API (project user JWTs) keep working at the
token endpoint. A project record may carry a `legacyOwnerId`; the first visit
reassigns those rows to the platform owner so they appear in the dashboard.

The two ownership paths are separate by design:

- **Dashboard clients** are owned by the Supabase platform account. They are
  intended for the app owner's own machine integrations, one per customer.
- **Admin API clients** are owned by the signed-in project auth user. They are
  intended for apps that let each end-customer create their own credentials.

A client created in one path does not appear in the other, but both are
verified by the same token endpoint and both work with RLS.

The optional customer email on the create form becomes the token's `email`
claim. It is stored in the customer's database, not in Patiom's control plane.

## Domains

- `app.patiom.dev` → `patiom-portal`
- `api.patiom.run`, `<ref>.patiom.run` → `patiom-api`
- `*.patiom.run/*` → future tenant issuers

The API Worker must **not** own `*.patiom.dev/*`: that route would swallow
`app.patiom.dev`. Only the explicit `api.patiom.dev` and the current
`<ref>.patiom.dev` custom domains remain. New tenants use `.run`.

## Local development

Put the OAuth client credentials in `apps/portal/.dev.vars`:

```sh
SUPABASE_OAUTH_CLIENT_ID=...
SUPABASE_OAUTH_CLIENT_SECRET=...
```

Then:

```sh
pnpm dev:portal
```

Open `http://localhost:8788/login`. The OAuth start endpoint derives the
callback from the request origin, so local sign-in uses
`http://localhost:8788/auth/callback` (register it on the OAuth app).

## Deploy

```sh
pnpm check
pnpm --filter @patiom/api exec wrangler d1 migrations apply patiom-control --remote
pnpm --filter @patiom/api exec wrangler deploy
pnpm --filter @patiom/portal run deploy
```

`run deploy` is required because `pnpm deploy` is reserved for pnpm's workspace
deploy command.

## Known limits

- The OAuth grant must include `database:write` (schema) and `auth:write` (OIDC
  provider). `secrets:read` is optional; without it, onboarding pauses and asks
  you to paste the publishable key.
- No service-role key is requested or stored.
- The Management API SQL endpoint is marked beta by Supabase. Re-run onboarding
  if its response shape changes.
- Sessions still use Workers KV, which is eventually consistent across colos.
  Moving them to the `control_db.sessions` table is the next step. The table is
  already in the D1 migration.
- `PROJECTS` KV is a 60-second cache. A TTL change can take up to that long to
  reach the token endpoint in another colo. D1 is the source of truth.
- Billing is a placeholder until after the first design partners.
