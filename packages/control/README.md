# Patiom control plane (D1)

The control plane is a single D1 database shared by `patiom-api` and
`patiom-portal`. It holds:

- `user`, `session`, `account`, `verification` — Better Auth core tables (ready for the auth migration)
- `connections` — Supabase Management OAuth tokens per Patiom user/org
- `projects` (including `access_token_ttl_seconds`, default 900, and `connection_id`)
- `events` (control-plane events for the Logs System tab)
- the legacy `owners`/`sessions` tables remain until the auth migration removes them

D1 is only reachable through the Worker bindings. There is no PostgREST or
service-role key.

## Create and migrate

```sh
pnpm --filter @patiom/api exec wrangler d1 create patiom-control
pnpm --filter @patiom/api exec wrangler d1 migrations apply patiom-control --remote
```

Put the database id into the `CONTROL_DB` binding in both
`apps/api/wrangler.jsonc` and `apps/portal/wrangler.jsonc`.

For local development:

```sh
pnpm --filter @patiom/api exec wrangler d1 migrations apply patiom-control --local
```

`PROJECTS` KV is a 60-second read-through cache for `project:<ref>`. D1 is the
source of truth.
