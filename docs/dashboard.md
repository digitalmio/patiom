# Owner dashboard

`apps/portal` is the owner console for Patiom. It runs on Cloudflare Workers
with TanStack Start, uses the same visual system as Zelko, and lives at
`https://app.patiom.dev`.

There is no end-user dashboard. Customers use their own control panels; this
dashboard is only for the person who connects a Supabase project and issues
machine credentials.

## Sign-in

Patiom has its own account system. The dashboard uses **Better Auth** with D1
for users and sessions:

- **Email OTP** via Cloudflare Email Service (6 digits, 5 minutes).
- **GitHub OAuth**, with account linking by verified email.
- Sessions live in the `control_db.session` table. No dashboard session data
  lives in KV.

```
*   /api/auth/*                 Better Auth (email OTP, GitHub, session)
GET /connect                    Review the Supabase permissions
GET /api/connect/start          Supabase Management OAuth consent
GET /auth/connect/callback      exchange code, store a connection
```

Connecting Supabase is a separate step from logging in. The login page only
handles Patiom accounts; the permission explanation lives on `/connect` so it
is shown at the moment Supabase is connected. One Patiom user can connect
several Supabase organizations, and each organization's Management tokens live
in its own `connections` row. Tokens are never sent to the browser.

## Supabase OAuth app

Create it under **Organization Settings → OAuth Apps**.

```
Name:          Patiom
Website:       https://patiom.dev
Redirect URIs: https://app.patiom.dev/auth/connect/callback
               http://localhost:8788/auth/connect/callback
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

The GitHub OAuth app uses:

```
Callback: https://app.patiom.dev/api/auth/callback/github
Local:    http://localhost:8788/api/auth/callback/github
```

## Bindings

`apps/portal/wrangler.jsonc` binds:

| Binding | Purpose |
|---|---|
| `CONTROL_DB` | D1 database: Better Auth users/sessions, `connections`, `projects`, `events` |
| `PROJECTS` | 60-second read-through cache for `project:<ref>` records |
| `EMAIL` | Cloudflare Email Service `send_email` binding for login codes |
| `DASHBOARD_URL` | Canonical dashboard origin |
| `ISSUER_BASE` | Runtime issuer base (`patiom.run`) |
| `API_BASE` | Admin API origin (`api.patiom.run`) |

The schema is in `packages/control/migrations`:

- `0001_control.sql` — projects, events, legacy owners/sessions
- `0002_better_auth.sql` — `user`, `session`, `account`, `verification`
- `0003_connections.sql` — Supabase Management connections
- `0004_legacy_projects.sql` — marks pre-auth projects as claimable
- `0005_otp_rate_limits.sql` — D1-backed login-code send limits
- `0006_connection_health.sql` — refresh lease, status, and last refresh error

Create D1 and apply migrations:

```sh
pnpm --filter @patiom/api exec wrangler d1 create patiom-control
pnpm --filter @patiom/api exec wrangler d1 migrations apply patiom-control --remote
```

Put the database id into both `apps/api/wrangler.jsonc` and
`apps/portal/wrangler.jsonc`. D1 is the source of truth; the `PROJECTS` KV
namespace is only a cache. D1 has no PostgREST/Data API surface.

## Auth secrets and email

```sh
pnpm --filter @patiom/portal exec wrangler secret put BETTER_AUTH_SECRET
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_SECRET
```

Set `AUTH_EMAIL_FROM` (for example `login@tx.patiom.dev`) and
`AUTH_EMAIL_NAME` (`Patiom`) as Worker vars. The sending domain must be
onboarded in **Cloudflare → Email Service → Email Sending**. On the Workers
Free plan, Cloudflare only delivers to verified destination addresses; use a
paid plan for arbitrary design-partner emails.

The OTP is stored hashed in D1. Do not set `AUTH_DEV_OTP` in production; it is
only for local development and logs the code instead of sending it.

Login-code sends are rate limited in D1 (`auth_otp_sends`) before Cloudflare
Email Service is called:

- per email: 1/minute, 5/hour, 50/day
- per IP: 50/hour, 100/day
- globally: 200/hour and 1000/day by default

The global caps are the bill guard and can be changed with
`OTP_HOURLY_LIMIT` and `OTP_DAILY_LIMIT` Worker vars. Reservations are removed
if the email provider fails, so a transient error does not consume quota.

## Connecting Supabase

When an owner clicks **Connect project**:

1. `/api/connect/start` requires a Patiom session and redirects to Supabase
   Management OAuth with PKCE.
2. Supabase lets the owner pick an organization.
3. `/auth/connect/callback` exchanges the code, derives the organization slug
   from the projects the grant can see, and upserts a `connections` row.
4. Pre-auth project records that belong to that organization are claimed by
   the signed-in user. Existing clients are reassigned from the legacy owner
   id to the Patiom user for dashboard ownership; `subject_user_id` is
   backfilled and matched to a real Supabase Auth user by email where possible.

The dashboard then lists projects across every connection. A project record
stores `connection_id`, and every Management API call uses that connection's
access token, refreshing it when needed.

Refreshes are serialized with a D1 lease because Supabase rotates refresh
tokens on every use. A cron runs every 15 minutes and refreshes connections
expiring within 15 minutes. If Supabase rejects the refresh token, the
connection is marked `reauth_required` and the dashboard shows **Reconnect
Supabase** instead of silently dropping projects.

Do not refresh the portal's connection out of band. For one-off SQL use
`SUPABASE_DB_URL`; for Management API scripts use a separate OAuth app or a
scoped personal access token.

## Onboarding

When an owner clicks **Set up** on a project:

1. The portal verifies the project is visible to one of the owner's
   connections.
2. It checks that `https://<ref>.<ISSUER_BASE>` serves OIDC discovery.
3. It runs `0003_patiom_schema.sql`, `0001_patiom.sql`,
   `0002_owner_ids.sql`, `0004_drop_zelko_aliases.sql`,
   `0005_client_usage.sql`, `0006_audit_events.sql`, and
   `0007_client_subject_user.sql` through
   `POST /v1/projects/{ref}/database/query`. `0003` renames an existing
   `zelko` schema in place and preserves data.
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
    '{"sub":"<patiom-user-uuid>","role":"authenticated"}', false) as claims
)
select q.*
from cfg
cross join lateral (
  select * from public.patiom_list_clients()
  where cfg.claims is not null
) q;
```

The management query sets `request.jwt.claims` to the Patiom user UUID so the
dashboard can list and manage clients owned by that Patiom user. That is only
for management. Each client also has a `subject_user_id`: the Supabase Auth
user the token acts as. `patiom.verify_client` returns that as `user_id`, so the
JWT `sub` is the selected Supabase user and `auth.uid()` matches a real
`auth.users` row.

`0002_owner_ids.sql` dropped the old foreign key from
`patiom.clients.user_id` to `auth.users(id)` so Patiom owner ids are valid
management owners. `0007_client_subject_user.sql` adds `subject_user_id`,
backfills existing rows, and updates the create/verify functions. Client rows,
hashes, and secrets still live only in the customer's database. The portal
never stores a client secret after the one-time display.

The two paths are separate by design:

- **Dashboard clients** are owned by the Patiom user for management. The owner
  chooses an existing Supabase Auth user, and tokens act as that user.
- **Admin API clients** are created by the signed-in project auth user. Their
  tokens act as that project user.

A client created in one path does not appear in the other, but both are
verified by the same token endpoint and both work with unchanged RLS.

The customer email is no longer just a claim. It identifies the Supabase Auth
user the token acts as, so that user must already exist in the project. The
email is stored in the customer's database, not in Patiom's control plane.

## Domains

- `app.patiom.dev` → `patiom-portal`
- `api.patiom.run`, `<ref>.patiom.run` → `patiom-api`
- `*.patiom.run/*` → future tenant issuers

The API Worker owns only `*.patiom.run/*` and `api.patiom.run`. It must
**not** own `*.patiom.dev/*`, or it would swallow `app.patiom.dev`. `.dev` is
reserved for the dashboard and docs; new project issuers always use `.run`.

## Local development

Put the auth and OAuth values in `apps/portal/.dev.vars`:

```sh
BETTER_AUTH_URL=http://localhost:8788
BETTER_AUTH_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
SUPABASE_OAUTH_CLIENT_ID=...
SUPABASE_OAUTH_CLIENT_SECRET=...
AUTH_EMAIL_FROM=login@tx.patiom.dev
AUTH_EMAIL_NAME=Patiom
AUTH_DEV_OTP=1
```

Then:

```sh
pnpm --filter @patiom/portal exec wrangler d1 migrations apply patiom-control --local
pnpm dev:portal
```

Open `http://localhost:8788/login`. With `AUTH_DEV_OTP=1`, the OTP is printed
in the dev log. The connect callback uses
`http://localhost:8788/auth/connect/callback`; register it on the Supabase
OAuth app.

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
- Connections refresh their Management access tokens automatically. If a
  refresh token is revoked, the owner must reconnect that organization.
- `PROJECTS` KV is a 60-second cache. A TTL change can take up to that long to
  reach the token endpoint in another colo. D1 is the source of truth.
- Cloudflare Email Service is in beta. Verify the `tx.patiom.dev` sending
  domain and the account plan before inviting design partners.
- Billing is a placeholder until after the first design partners.
