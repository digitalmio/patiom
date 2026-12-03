import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/connect")({
  head: () => ({
    meta: [
      { title: "Connect Supabase · Patiom docs" },
      {
        name: "description",
        content: "Install the Patiom schema and add the Custom OIDC provider.",
      },
    ],
  }),
  component: ConnectPage,
});

function ConnectPage() {
  return (
    <DocPage
      eyebrow="Start"
      title="Connect a Supabase project"
      description="Onboarding installs one schema, adds one Custom OIDC provider, and connects the publishable key. It is idempotent."
    >
      <h2>From the dashboard</h2>
      <ol>
        <li>
          Log in to <a href="https://app.patiom.dev">app.patiom.dev</a> with email or GitHub, then connect your Supabase organization.
        </li>
        <li>
          Pick the project and click <strong>Set up</strong>.
        </li>
        <li>
          If Patiom cannot read the publishable key automatically, paste it from
          Supabase → Project Settings → API Keys. Use the publishable key, never the
          secret key.
        </li>
      </ol>

      <h2>What onboarding changes</h2>
      <table>
        <thead>
          <tr>
            <th>Change</th>
            <th>Why</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              Installs the <code>patiom</code> schema
            </td>
            <td>
              Client rows, hashed secrets, scopes, settings, and audit. All access is
              through security-definer RPCs.
            </td>
          </tr>
          <tr>
            <td>
              Adds <code>https://&lt;ref&gt;.patiom.run</code> as a Custom OIDC provider
            </td>
            <td>Lets Supabase verify the short-lived JWTs Patiom issues.</td>
          </tr>
          <tr>
            <td>Reads or accepts the publishable key</td>
            <td>
              PostgREST requires an <code>apikey</code> header even when a JWT is present.
              The publishable key is designed to be public.
            </td>
          </tr>
          <tr>
            <td>Registers the project in Patiom&apos;s control plane</td>
            <td>
              Maps your project ref to the issuer and publishable key. No client secrets
              are copied.
            </td>
          </tr>
        </tbody>
      </table>

      <DocNote title="Asymmetric signing keys" variant="warning">
        Supabase must use ES256 or RS256 Auth signing keys. Legacy HS256 projects cannot
        be verified safely from outside the project. Migrate under Authentication → JWT
        Signing Keys before onboarding.
      </DocNote>

      <h2>Verify the issuer</h2>
      <p>After onboarding, these endpoints should respond over HTTPS:</p>
      <CodeBlock
        title="Discovery"
        language="bash"
        code={`curl https://<project-ref>.patiom.run/.well-known/openid-configuration
curl https://<project-ref>.patiom.run/.well-known/jwks.json`}
      />
      <p>
        The discovery document should advertise the same issuer URL, a{" "}
        <code>token_endpoint</code>, and a <code>jwks_uri</code>. The dashboard&apos;s
        overview page has a <strong>Run check</strong> button that checks both.
      </p>

      <h2 id="manual-setup">Manual setup</h2>
      <p>
        The dashboard is the easiest path, but the same steps can be done by hand or from
        CI. You need a direct Postgres connection (Supabase pooler) or the SQL editor.
      </p>
      <CodeBlock
        title="Apply the schema"
        language="bash"
        code={`# from the repo
pnpm schema:apply

# or with psql (0003 must run before 0001 on an existing install)
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0003_patiom_schema.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0001_patiom.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0002_owner_ids.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0004_drop_zelko_aliases.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0005_client_usage.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \\
  -f packages/schema/sql/0006_audit_events.sql`}
      />
      <p>Then add the issuer in Supabase:</p>
      <blockquote>
        Authentication → Sign In / Providers → Third-Party Auth → Add provider → Custom
        OIDC
      </blockquote>
      <CodeBlock
        title="Issuer URL"
        language="text"
        code="https://<project-ref>.patiom.run"
      />
      <p>
        Finally, register the project. For local development, <code>pnpm seed</code> writes
        the JSON store the local API reads. For production, put the record in the{" "}
        <code>PROJECTS</code> KV namespace:
      </p>
      <CodeBlock
        title="Register the project"
        language="bash"
        code={`# local development
pnpm seed

# production KV
pnpm --filter @patiom/api exec wrangler kv key put --binding PROJECTS \\
  "project:<ref>" \\
  '{"ref":"<ref>","supabaseUrl":"https://<ref>.supabase.co","publishableKey":"sb_publishable_...","issuerBase":"patiom.run","status":"ready","createdAt":"..."}' \\
  --remote`}
      />

      <h2>Permissions used</h2>
      <p>
        The dashboard&apos;s OAuth app asks for Projects read, Database write, and Auth
        write. Secrets read is optional; without it, onboarding asks you to paste the
        publishable key. See <a href="https://app.patiom.dev/permissions">the permission notes</a> for the exact
        grant and what Patiom never touches.
      </p>
    </DocPage>
  );
}
