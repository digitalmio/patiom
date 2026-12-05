import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: [
      { title: "Getting started · Patiom docs" },
      {
        name: "description",
        content: "Turn per-customer API keys into short-lived Supabase JWTs.",
      },
    ],
  }),
  component: GettingStartedPage,
});

function GettingStartedPage() {
  return (
    <DocPage
      eyebrow="Documentation"
      title="Machine-to-machine auth for Supabase"
      description="Patiom turns per-customer API keys into short-lived Supabase JWTs. Clients call Supabase directly. There is no proxy."
    >
      <h2>How it works</h2>
      <p>
        You create one <strong>client</strong> per customer or machine and assign it to
        that customer&apos;s Supabase Auth user. The client authenticates with a client id
        and secret, receives a short-lived ES256 JWT, and sends that JWT to Supabase with
        the project&apos;s publishable key. Supabase verifies the token through a Custom
        OIDC provider and your existing RLS policies decide which rows and actions are
        allowed.
      </p>
      <DocNote title="Your code stays the same" variant="success">
        Each client is assigned to a Supabase Auth user, and its token carries that
        user&apos;s <code>auth.uid()</code>. Existing RLS policies,{" "}
        <code>auth.users</code> foreign keys, and application code keep working
        unchanged. No schema, RLS, or query changes are required.
      </DocNote>
      <table>
        <thead>
          <tr>
            <th>Actor</th>
            <th>What it does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Owner</td>
            <td>
              Connects a Supabase project at{" "}
              <a href="https://app.patiom.dev">app.patiom.dev</a>, then creates,
              rotates, and revokes clients.
            </td>
          </tr>
          <tr>
            <td>Machine client</td>
            <td>
              Calls <code>POST https://&lt;ref&gt;.patiom.run/oauth/token</code> with its
              client id and secret.
            </td>
          </tr>
          <tr>
            <td>Supabase</td>
            <td>
              Verifies the JWT against the issuer JWKS, sets the Postgres role, and
              applies RLS.
            </td>
          </tr>
        </tbody>
      </table>

      <h2>The five-minute path</h2>
      <ol>
        <li>
          <strong>Connect a project.</strong> Sign in at{" "}
          <a href="https://app.patiom.dev">app.patiom.dev</a> and pick a Supabase
          project. Patiom installs the <code>patiom</code> schema, adds a Custom OIDC
          provider, and connects the publishable key.
        </li>
        <li>
          <strong>Create a client.</strong> Open the project → API clients → New client.
          Give it a name and the scopes your customer needs. The secret is shown once.
        </li>
        <li>
          <strong>Exchange the credentials.</strong>
        </li>
      </ol>
      <CodeBlock
        title="Issue a token"
        language="bash"
        code={`curl -u "$CLIENT_ID:$CLIENT_SECRET" \\
  --data "grant_type=client_credentials&scope=read:items" \\
  https://<project-ref>.patiom.run/oauth/token`}
      />
      <p>The response contains a short-lived Supabase JWT:</p>
      <CodeBlock
        title="Response"
        language="json"
        code={`{
  "access_token": "<ES256 JWT>",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "read:items"
}`}
      />
      <ol start={4}>
        <li>
          <strong>Call Supabase.</strong> Send the publishable key in <code>apikey</code>{" "}
          and the token in <code>Authorization</code>.
        </li>
      </ol>
      <CodeBlock
        title="Query with RLS"
        language="bash"
        code={`curl "https://<project-ref>.supabase.co/rest/v1/items?select=*" \\
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN"`}
      />

      <DocNote title="No proxy" variant="success">
        Patiom is only in the token exchange path. Data requests go straight from your
        customer to Supabase, so Patiom is not a latency or availability dependency for
        normal traffic.
      </DocNote>

      <h2>Before you start</h2>
      <ul>
        <li>A Supabase project you own.</li>
        <li>
          Asymmetric Auth signing keys (ES256 or RS256). Legacy HS256 projects cannot be
          verified safely from outside the project.
        </li>
        <li>
          Permission to add a Custom OIDC provider and run SQL during onboarding, or an
          operator who can do it manually.
        </li>
      </ul>

      <h2>Where things live</h2>
      <p>
        The customer&apos;s Supabase project is the source of truth for the{" "}
        <code>patiom</code> schema: client rows, hashed secrets, scopes, and the audit
        trail. Patiom&apos;s control plane holds the project registry, owner/org mapping,
        OAuth tokens, and billing. Patiom never stores a client secret after the one-time
        display.
      </p>

      <h2>Next</h2>
      <ul>
        <li>
          <a href="/docs/connect">Connect Supabase</a> — what onboarding changes, and the
          manual path.
        </li>
        <li>
          <a href="/docs/tokens">Token endpoint</a> — request formats, claims, and errors.
        </li>
        <li>
          <a href="/docs/supabase">Supabase and RLS</a> — policies that use{" "}
          <code>tenant_id</code> and <code>scopes</code>.
        </li>
      </ul>
    </DocPage>
  );
}
