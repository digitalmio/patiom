import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/security")({
  head: () => ({
    meta: [
      { title: "Security and permissions · Patiom docs" },
      {
        name: "description",
        content: "What Patiom can access, what it never touches, and how to revoke it.",
      },
    ],
  }),
  component: SecurityPage,
});

function SecurityPage() {
  return (
    <DocPage
      eyebrow="Reference"
      title="Security and permissions"
      description="The short version: we ask for the access needed to install the schema and manage clients, and nothing else. The customer database stays the source of truth."
    >
      <DocNote title="Plain-language permission notes" variant="success">
        The same content, without the API details, is at{" "}
        <a href="https://app.patiom.dev/permissions">/permissions</a>.
      </DocNote>

      <h2>OAuth scopes</h2>
      <table>
        <thead>
          <tr>
            <th>Scope</th>
            <th>Used for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>projects:read</code>
            </td>
            <td>
              List projects and metadata so you can pick one. Patiom only calls{" "}
              <code>GET /v1/projects</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>database:write</code>
            </td>
            <td>
              Run the <code>patiom</code> schema migration and the security-definer RPCs for
              client CRUD. This is the broadest permission.
            </td>
          </tr>
          <tr>
            <td>
              <code>auth:write</code>
            </td>
            <td>Add one Custom OIDC provider for the project issuer.</td>
          </tr>
          <tr>
            <td>
              <code>auth:read</code> (optional)
            </td>
            <td>Check whether the provider already exists before adding it.</td>
          </tr>
          <tr>
            <td>
              <code>secrets:read</code> (optional)
            </td>
            <td>
              Read the publishable entry from the project API keys. Patiom never stores or
              uses a secret key. Without it, onboarding asks you to paste the publishable key.
            </td>
          </tr>
        </tbody>
      </table>

      <h3>Minimum useful grant</h3>
      <CodeBlock
        title="Scopes"
        language="text"
        code={`projects:read
database:write
auth:write
# optional
auth:read
secrets:read`}
      />

      <h2>What Patiom never asks for</h2>
      <ul>
        <li>Your database password.</li>
        <li>Your service-role or secret key.</li>
        <li>Your users&apos; passwords or sessions.</li>
        <li>Your application table data, copied or exported.</li>
        <li>Your client secrets after the one-time display.</li>
      </ul>

      <h2>Where data lives</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Location</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Client ids, hashes, prefixes, scopes, audit</td>
            <td>Customer&apos;s Supabase database, <code>patiom</code> schema.</td>
          </tr>
          <tr>
            <td>Plaintext client secrets</td>
            <td>Shown once to the owner; never stored by Patiom.</td>
          </tr>
          <tr>
            <td>Project registry, owner/org mapping</td>
            <td>Patiom control plane (Cloudflare KV).</td>
          </tr>
          <tr>
            <td>OAuth access and refresh tokens</td>
            <td>Patiom control plane KV, server-side only.</td>
          </tr>
          <tr>
            <td>Signing key</td>
            <td>Worker secret, never in Postgres.</td>
          </tr>
        </tbody>
      </table>

      <h2>Database footprint</h2>
      <p>
        The data plane is intentionally small: 4 tables, 7 internal functions, and 5
        public wrappers. There are no triggers, cron jobs, background workers, or extra
        containers. <code>pgcrypto</code> is already part of Supabase, so Patiom does not
        install another extension or service.
      </p>
      <p>
        The dashboard uses the Management API only during onboarding and client changes.
        The token endpoint uses PostgREST. Patiom does not hold persistent database
        connections.
      </p>
      <CodeBlock
        title="Inspect the footprint"
        language="sql"
        code={`select
  (select count(*) from pg_tables
    where schemaname = 'patiom') as tables,
  (select count(*) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'patiom') as internal_functions,
  (select count(*) from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'patiom_%') as public_rpcs;`}
      />
      <DocNote title="Self-hosting on a small VM" variant="info">
        Patiom adds a few KB of catalogue metadata. The full Supabase stack (Postgres,
        GoTrue, PostgREST, Realtime, Storage, Kong) is the main memory consumer; a 0.5 GB
        VM is below the recommended size for that stack, with or without Patiom.
      </DocNote>

      <h2>Token model</h2>
      <ul>
        <li>ES256, 15-minute expiry, no refresh token.</li>
        <li>
          <code>sub</code> is a UUID so <code>auth.uid()</code> works.
        </li>
        <li>
          <code>role=authenticated</code> and <code>aud=authenticated</code>.
        </li>
        <li>
          Revocation takes effect at the next token exchange. A token already issued remains
          valid until expiry.
        </li>
        <li>
          Supabase caches JWKS; key rotation propagates with that cache (up to about 30
          minutes).
        </li>
      </ul>

      <h2>Rate limits</h2>
      <ul>
        <li>Token endpoint: 120 requests/minute per IP.</li>
        <li>Admin API: 120 requests/minute per user.</li>
        <li>
          Client secrets are 256-bit random values, so brute force is not a realistic path.
        </li>
      </ul>

      <h2>Revoke access</h2>
      <p>
        Supabase Dashboard → Organization Settings → OAuth Apps → Patiom → Revoke access.
        Revoking stops onboarding and dashboard management. Existing machine clients keep
        working because their rows and the OIDC provider live in your project.
      </p>

      <h2>The database-write trade-off</h2>
      <p>
        <code>database:write</code> lets Patiom run SQL as the project owner. We use it only
        for the schema migration and the <code>patiom_*</code> RPCs, but the capability is
        broader than the use. If you want to reduce the blast radius:
      </p>
      <ul>
        <li>Use a dedicated Supabase project for Patiom-managed machine clients.</li>
        <li>Revoke the OAuth grant after onboarding if you only need existing clients.</li>
        <li>Use the manual setup path and manage clients with the admin API or SQL.</li>
      </ul>

      <DocNote title="Customer owns the database" variant="warning">
        The customer has root on the <code>patiom</code> schema. Patiom does not pretend the
        data is exclusive. If legal ownership or tamper resistance becomes a requirement,
        add encrypted replication or envelope encryption.
      </DocNote>
    </DocPage>
  );
}
