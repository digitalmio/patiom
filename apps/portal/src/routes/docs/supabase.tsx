import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/supabase")({
  head: () => ({
    meta: [
      { title: "Supabase and RLS · Patiom docs" },
      {
        name: "description",
        content: "Use Patiom JWTs with PostgREST and row-level security.",
      },
    ],
  }),
  component: SupabasePage,
});

function SupabasePage() {
  return (
    <DocPage
      eyebrow="Use"
      title="Supabase and RLS"
      description="Patiom does not replace Supabase Auth policies. It gives PostgREST a verified JWT with useful claims; your RLS policies still decide everything."
    >
      <h2>Send the token to Supabase</h2>
      <p>
        Every request needs the project&apos;s publishable key in <code>apikey</code> and
        the Patiom token in <code>Authorization</code>. The publishable key is safe to
        expose; never use the secret or service-role key in a client.
      </p>
      <CodeBlock
        title="PostgREST request"
        language="bash"
        code={`curl "https://<project-ref>.supabase.co/rest/v1/items?select=*" \\
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN"`}
      />

      <h2>Claims available to policies</h2>
      <p>
        Supabase exposes the JWT through <code>auth.jwt()</code>. Patiom sets{" "}
        <code>tenant_id</code>, <code>client_id</code>, <code>scopes</code>, and{" "}
        <code>scope</code>, and sets <code>sub</code> to the assigned Supabase
        user&apos;s UUID so <code>auth.uid()</code> matches an existing{" "}
        <code>auth.users</code> user.
      </p>
      <CodeBlock
        title="Inspect claims"
        language="sql"
        code={`select auth.jwt();`}
      />

      <h2>Example table</h2>
      <CodeBlock
        title="Schema"
        language="sql"
        code={`create table public.items (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  owner_id uuid not null,
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.items enable row level security;`}
      />

      <h2>Read policy</h2>
      <p>
        Match the project ref with <code>tenant_id</code> and require the{" "}
        <code>read:items</code> scope. This is the policy used by the demo project.
      </p>
      <CodeBlock
        title="Select policy"
        language="sql"
        code={`create policy "patiom read items"
  on public.items
  for select
  to authenticated
  using (
    tenant_id = (auth.jwt() ->> 'tenant_id')
    and (auth.jwt() -> 'scopes') ? 'read:items'
  );`}
      />

      <h2>Write policy</h2>
      <p>
        For inserts, require a write scope and bind the row to the token subject with{" "}
        <code>auth.uid()</code>.
      </p>
      <CodeBlock
        title="Insert policy"
        language="sql"
        code={`create policy "patiom insert own items"
  on public.items
  for insert
  to authenticated
  with check (
    tenant_id = (auth.jwt() ->> 'tenant_id')
    and (auth.jwt() -> 'scopes') ? 'write:items'
    and owner_id = auth.uid()
  );`}
      />

      <DocNote title="Scopes are just claims" variant="info">
        Patiom enforces that a client can only request scopes assigned to it. It does not
        decide what those scopes mean. A scope is useful only if a policy checks it.
      </DocNote>

      <h2>What Supabase does with the token</h2>
      <ol>
        <li>
          Reads <code>iss</code> and fetches JWKS from the issuer (cached).
        </li>
        <li>
          Verifies the ES256 signature, <code>iss</code>, <code>aud</code>, and expiry.
        </li>
        <li>
          Sets the Postgres role from <code>role</code> (<code>authenticated</code>).
        </li>
        <li>
          Makes <code>auth.jwt()</code> and <code>auth.uid()</code> available to RLS.
        </li>
      </ol>

      <h2>Common mistakes</h2>
      <ul>
        <li>
          <strong>Missing <code>apikey</code>.</strong> Third-Party Auth still requires the
          publishable key header.
        </li>
        <li>
          <strong>Wrong issuer.</strong> <code>iss</code> must exactly match the Custom OIDC
          provider URL, including the scheme and host.
        </li>
        <li>
          <strong>Legacy HS256 project.</strong> Supabase cannot verify an external ES256
          token unless the project can fetch JWKS; use asymmetric signing keys.
        </li>
        <li>
          <strong>Scope name mismatch.</strong> <code>read:items</code> and{" "}
          <code>items:read</code> are different strings.
        </li>
        <li>
          <strong>Empty rows are not an error.</strong> A 200 with <code>[]</code> usually
          means the policy rejected the row, not that the token is invalid.
        </li>
      </ul>

      <p>
        If Supabase returns 401, see <a href="/docs/troubleshooting">Troubleshooting</a>.
      </p>
    </DocPage>
  );
}
