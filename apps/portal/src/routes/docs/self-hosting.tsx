import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/self-hosting")({
  head: () => ({
    meta: [
      { title: "Self-hosting · Patiom docs" },
      {
        name: "description",
        content: "Run the API and dashboard on your own Cloudflare account.",
      },
    ],
  }),
  component: SelfHostingPage,
});

function SelfHostingPage() {
  return (
    <DocPage
      eyebrow="Reference"
      title="Self-hosting"
      description="The schema, SDK, and CLI are open source. The hosted API and dashboard are the product. Here is how to run the whole stack yourself."
    >
      <DocNote title="Not turnkey yet" variant="warning">
        Self-hosting is supported for development and operators who are comfortable with
        Cloudflare Workers, KV, and DNS. The hosted service is the recommended path.
      </DocNote>

      <h2>Layout</h2>
      <CodeBlock
        title="Repository"
        language="text"
        code={`apps/api             Hono API + issuer + admin API
apps/portal          Owner dashboard (TanStack Start)
packages/core        ES256 keys, JWT claims, scopes
packages/schema      SQL migrations and RPCs
packages/sdk         TypeScript admin SDK
scripts              keygen, schema, seed, onboarding`}
      />

      <h2>Prerequisites</h2>
      <ul>
        <li>Node 24 and pnpm 10.</li>
        <li>A Cloudflare account with a zone you control.</li>
        <li>A Supabase project with asymmetric Auth signing keys.</li>
        <li>Wrangler authenticated to your Cloudflare account.</li>
      </ul>

      <h2>1. Generate the signing key</h2>
      <CodeBlock
        title="Keygen"
        language="bash"
        code={`pnpm install
pnpm keygen`}
      />
      <p>
        Put the printed <code>SIGNING_KEY_JWK</code> in <code>.env.local</code> for local
        work and in the Worker secret for production.
      </p>

      <h2>2. Apply the data plane</h2>
      <CodeBlock
        title="Schema"
        language="bash"
        code={`# .env.local needs SUPABASE_DB_URL
pnpm schema:apply
pnpm schema:smoke`}
      />
      <p>
        Then add <code>https://&lt;ref&gt;.patiom.run</code> as a Custom OIDC provider and
        seed the project record (see <a href="/docs/connect">Connect Supabase</a>).
      </p>

      <h2>3. Deploy the API</h2>
      <CodeBlock
        title="API worker"
        language="bash"
        code={`cd apps/api
pnpm exec wrangler d1 create patiom-control
pnpm exec wrangler d1 migrations apply patiom-control --remote
pnpm exec wrangler kv namespace create PROJECTS

pnpm exec wrangler secret put SIGNING_KEY_JWK
pnpm exec wrangler deploy`}
      />
      <p>
        Put the D1 id and KV id into <code>apps/api/wrangler.jsonc</code> and the
        same D1 id into <code>apps/portal/wrangler.jsonc</code>. Attach{" "}
        <code>api.patiom.run</code> and a wildcard route for{" "}
        <code>*.patiom.run/*</code>. For zero-touch tenants, add a proxied wildcard DNS
        record (<code>*</code> → <code>192.0.2.1</code>) so Cloudflare routes every
        <code>&lt;ref&gt;.patiom.run</code> to the Worker.
      </p>

      <h2>4. Deploy the dashboard</h2>
      <p>
        Create the GitHub and Supabase OAuth apps, add a
        <code>send_email</code> binding for Cloudflare Email Service, and set the
        dashboard secrets:
      </p>
      <CodeBlock
        title="Dashboard worker"
        language="bash"
        code={`pnpm --filter @patiom/portal exec wrangler secret put BETTER_AUTH_SECRET
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_ID
pnpm --filter @patiom/portal exec wrangler secret put SUPABASE_OAUTH_CLIENT_SECRET

pnpm --filter @patiom/portal run deploy`}
      />
      <p>
        Use <code>run deploy</code>: bare <code>pnpm deploy</code> is pnpm&apos;s workspace
        deploy command. The dashboard needs the <code>CONTROL_DB</code> D1 binding,
        the <code>PROJECTS</code> cache, and the <code>EMAIL</code> binding. See{" "}
        <a href="/docs/connect">Connect Supabase</a> for the OAuth scopes, and set
        <code>AUTH_EMAIL_FROM</code> to a verified Cloudflare Email Service sender.
      </p>

      <h2>Environment</h2>
      <table>
        <thead>
          <tr>
            <th>Variable</th>
            <th>Used by</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>SIGNING_KEY_JWK</code>
            </td>
            <td>API secret. ES256 private key.</td>
          </tr>
          <tr>
            <td>
              <code>CONTROL_DB</code> (D1)
            </td>
            <td>API and dashboard. Users, sessions, connections, projects, events.</td>
          </tr>
          <tr>
            <td>
              <code>PROJECTS</code> (KV)
            </td>
            <td>60-second read-through cache for project records.</td>
          </tr>
          <tr>
            <td>
              <code>EMAIL</code> (send_email)
            </td>
            <td>Dashboard. Sends email OTP login codes.</td>
          </tr>
          <tr>
            <td>
              <code>BETTER_AUTH_SECRET</code>
            </td>
            <td>Dashboard secret. Signs session and connect state cookies.</td>
          </tr>
          <tr>
            <td>
              <code>GITHUB_CLIENT_ID</code> / <code>GITHUB_CLIENT_SECRET</code>
            </td>
            <td>Dashboard secrets. GitHub login.</td>
          </tr>
          <tr>
            <td>
              <code>SUPABASE_OAUTH_CLIENT_ID</code>
            </td>
            <td>Dashboard secret. Connecting Supabase organizations.</td>
          </tr>
          <tr>
            <td>
              <code>SUPABASE_OAUTH_CLIENT_SECRET</code>
            </td>
            <td>Dashboard secret.</td>
          </tr>
          <tr>
            <td>
              <code>ISSUER_BASE</code>
            </td>
            <td>
              API and dashboard. Canonical runtime domain, e.g. <code>patiom.run</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>DASHBOARD_URL</code>
            </td>
            <td>Dashboard fallback origin.</td>
          </tr>
        </tbody>
      </table>

      <h2>Local development</h2>
      <CodeBlock
        title="Two terminals"
        language="bash"
        code={`# API on :8787
pnpm dev

# Dashboard on :8788
pnpm dev:portal`}
      />
      <p>
        Put the OAuth client id and secret in <code>apps/portal/.dev.vars</code> and
        register <code>http://localhost:8788/auth/connect/callback</code> on the Supabase
        OAuth app and <code>http://localhost:8788/api/auth/callback/github</code> on
        the GitHub OAuth app.
      </p>

      <h2>Checks</h2>
      <CodeBlock
        title="Before deploying"
        language="bash"
        code={`pnpm check
pnpm schema:smoke
pnpm issuer:check https://<ref>.patiom.run`}
      />
    </DocPage>
  );
}
