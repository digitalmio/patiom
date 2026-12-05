# Supabase setup

This is the customer-side configuration for a Patiom project.

## 1. Use asymmetric Auth signing keys

Patiom's admin API verifies the customer's Supabase user JWTs against the
project JWKS. Legacy HS256 projects cannot be verified safely from outside the
project, so onboarding requires asymmetric keys:

Supabase Dashboard → Authentication → JWT Signing Keys → migrate/rotate to
ES256 or RS256.

The JWKS is public:

```
https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
```

## 2. Add the Patiom issuer

Supabase Dashboard → Authentication → Sign In / Providers → Third-Party Auth →
Add provider → Custom OIDC.

Issuer URL:

```
https://<project-ref>.patiom.run
```

(For local development the issuer is `http://<ref>.localhost:8787`, but Supabase
Cloud requires HTTPS. Deploy or use a tunnel before adding it.)

Supabase reads:

```
https://<project-ref>.patiom.run/.well-known/openid-configuration
https://<project-ref>.patiom.run/.well-known/jwks.json
```

Requirements met by the API:

- asymmetric ES256 JWT with a `kid`
- `iss` exactly matches the issuer URL
- `role: authenticated`
- `sub` is the Supabase Auth user the client is assigned to (dashboard clients
  use the selected user; admin-API clients use the project auth user)
- optional `email`, `tenant_id`, `client_id`, `scopes` claims

## 3. Create an RLS-protected table

```sql
create table public.items (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  owner_id uuid not null references auth.users(id),
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.items enable row level security;

create policy "patiom read items"
  on public.items
  for select
  to authenticated
  using (
    tenant_id = (auth.jwt()->>'tenant_id')
    and (auth.jwt()->'scopes') ? 'read:items'
  );

create policy "patiom insert own items"
  on public.items
  for insert
  to authenticated
  with check (
    tenant_id = (auth.jwt()->>'tenant_id')
    and owner_id = auth.uid()
  );
```

`auth.uid()` works because Patiom sets `sub` to the assigned Supabase Auth
user's UUID. Dashboard-created clients use the user selected by email; clients
created through the admin API use the project auth user. Existing user-level
RLS and `auth.users` foreign keys keep working unchanged.
Use `auth.jwt()->>'sub'` if you ever issue tokens with a non-UUID subject.

## 4. Create a client

From the app's backend/control panel, using the signed-in user's Supabase access
token:

```bash
curl https://api.patiom.run/v1/clients \
  -H "Authorization: Bearer $SUPABASE_USER_JWT" \
  -H "content-type: application/json" \
  -d '{"name":"Production","scopes":["read:items"]}'
```

Response:

```json
{
  "client_id": "cli_...",
  "client_secret": "zcs_..."
}
```

The secret is shown once. Store it in the app's own secret manager.

Or use the SDK:

```ts
import { createPatiomClient } from "@patiom/sdk";

const patiom = createPatiomClient({
  getAccessToken: () => supabase.auth.getSession().then(({ data }) => data.session!.access_token),
});

const client = await patiom.createClient({
  name: "Production",
  scopes: ["read:items"],
});
```

## 5. Get a machine token

```bash
curl https://<project-ref>.patiom.run/oauth/token \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  --data "grant_type=client_credentials&scope=read:items"
```

Response:

```json
{
  "access_token": "<ES256 JWT>",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "read:items"
}
```

`expires_in` is 900 by default. It reflects the project's configured access
token lifetime (60–3600 seconds).

## 6. Call Supabase

```bash
curl "https://<project-ref>.supabase.co/rest/v1/items?select=*" \
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

The `apikey` header is required even with Third-Party Auth. Use the publishable
key, never the secret/service-role key.

## Troubleshooting

**401 from Supabase**

- Is the issuer URL exactly the `iss` in the token?
- Is the issuer added as a Custom OIDC provider in that project?
- Is the JWT ES256 with a `kid`?
- Did you wait for Supabase to refresh JWKS after a key rotation (up to ~30
  minutes)?

**403 / RLS returns no rows**

- The token must have `role: authenticated`.
- Check the claims with `select auth.jwt();` inside a policy or SQL editor.
- If `sub` is not a UUID, `auth.uid()` fails; use `auth.jwt()->>'sub'`.

**Admin API 401**

- The project must use asymmetric signing keys.
- The Supabase user JWT must be fresh and issued by the same project URL.
- The project must be registered with Patiom and `status = ready`.

**Admin API 404 `project_not_onboarded`**

- The `iss` in the Supabase JWT maps to `<ref>`, but no project record exists.
- Seed the project or run onboarding.

**Token endpoint 503 `project_misconfigured`**

- `publishableKey` is empty in the project record. Copy the project's
  publishable key.
