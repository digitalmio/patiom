import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/api")({
  head: () => ({
    meta: [
      { title: "API reference · Patiom docs" },
      {
        name: "description",
        content: "Issuer, token, and admin API endpoints.",
      },
    ],
  }),
  component: ApiPage,
});

function ApiPage() {
  return (
    <DocPage
      eyebrow="Reference"
      title="API reference"
      description="Two surfaces: the per-project issuer for machine clients, and the admin API for app backends."
    >
      <h2>Base URLs</h2>
      <table>
        <thead>
          <tr>
            <th>Surface</th>
            <th>Base URL</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Issuer</td>
            <td>
              <code>https://&lt;project-ref&gt;.patiom.run</code>
            </td>
          </tr>
          <tr>
            <td>Admin API</td>
            <td>
              <code>https://api.patiom.run</code>
            </td>
          </tr>
          <tr>
            <td>Dashboard</td>
            <td>
              <code>https://app.patiom.dev</code>
            </td>
          </tr>
        </tbody>
      </table>

      <h2>Authentication</h2>
      <ul>
        <li>
          <strong>Issuer:</strong> client id and secret (HTTP Basic or form fields). See{" "}
          <a href="/docs/tokens">Token endpoint</a>.
        </li>
        <li>
          <strong>Admin API:</strong>{" "}
          <code>Authorization: Bearer &lt;Supabase user JWT&gt;</code> from the customer
          project. The JWT is verified against the project JWKS. Never use a service-role
          key.
        </li>
      </ul>

      <h2>Issuer endpoints</h2>
      <table>
        <thead>
          <tr>
            <th>Method</th>
            <th>Path</th>
            <th>Purpose</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>GET</td>
            <td>
              <code>/.well-known/openid-configuration</code>
            </td>
            <td>OIDC discovery.</td>
          </tr>
          <tr>
            <td>GET</td>
            <td>
              <code>/.well-known/jwks.json</code>
            </td>
            <td>Public signing keys.</td>
          </tr>
          <tr>
            <td>POST</td>
            <td>
              <code>/oauth/token</code>
            </td>
            <td>
              <code>client_credentials</code> exchange.
            </td>
          </tr>
          <tr>
            <td>GET</td>
            <td>
              <code>/oauth/authorize</code>
            </td>
            <td>
              Returns <code>unsupported_response_type</code>. Patiom is M2M only.
            </td>
          </tr>
          <tr>
            <td>GET</td>
            <td>
              <code>/healthz</code>
            </td>
            <td>Liveness check.</td>
          </tr>
        </tbody>
      </table>

      <DocNote title="Discovery aliases" variant="info">
        The API also answers <code>/.well-known/oauth-authorization-server</code>,{" "}
        <code>/.well-known/jwks</code>, <code>/jwks</code>, and <code>/jwks.json</code> for
        clients that ignore <code>jwks_uri</code>.
      </DocNote>

      <h2>Admin API</h2>
      <h3>
        <code>GET /v1/project</code>
      </h3>
      <p>Resolves the project and issuer from the user JWT.</p>
      <CodeBlock
        title="200 OK"
        language="json"
        code={`{
  "project": {
    "ref": "abcdefghijklmnopqrst",
    "supabaseUrl": "https://abcdefghijklmnopqrst.supabase.co",
    "status": "ready"
  },
  "issuer": "https://abcdefghijklmnopqrst.patiom.run",
  "user": { "sub": "<uuid>", "email": "owner@example.com" }
}`}
      />

      <h3>
        <code>GET /v1/clients</code>
      </h3>
      <p>Lists clients owned by the signed-in project user.</p>
      <CodeBlock
        title="200 OK"
        language="json"
        code={`{
  "clients": [
    {
      "id": "cli_...",
      "name": "Acme production",
      "scopes": ["read:items"],
      "created_at": "2026-11-29T12:00:00.000Z",
      "last_used_at": null,
      "revoked_at": null,
      "use_count": 42
    }
  ]
}`}
      />

      <h3>
        <code>POST /v1/clients</code>
      </h3>
      <p>Creates a client owned by the signed-in project user.</p>
      <CodeBlock
        title="Request"
        language="json"
        code={`{
  "name": "Acme production",
  "scopes": ["read:items", "write:orders"]
}`}
      />
      <CodeBlock
        title="201 Created"
        language="json"
        code={`{
  "client_id": "cli_...",
  "client_secret": "zcs_..."
}`}
      />
      <p>The secret is returned once and never stored in plaintext.</p>

      <h3>
        <code>POST /v1/clients/:id/rotate</code>
      </h3>
      <p>Replaces the secret and returns the new one once.</p>
      <CodeBlock
        title="200 OK"
        language="json"
        code={`{
  "client_id": "cli_...",
  "client_secret": "zcs_..."
}`}
      />

      <h3>
        <code>DELETE /v1/clients/:id</code>
      </h3>
      <p>Revokes the client. Existing tokens keep working until they expire.</p>
      <CodeBlock
        title="200 OK"
        language="json"
        code={`{ "revoked": true }`}
      />

      <h2>Errors</h2>
      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Error</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>400</td>
            <td>
              <code>invalid_request</code>
            </td>
            <td>Missing or invalid field.</td>
          </tr>
          <tr>
            <td>401</td>
            <td>
              <code>unauthorized</code> / <code>invalid_token</code>
            </td>
            <td>Missing or unverifiable Supabase user JWT.</td>
          </tr>
          <tr>
            <td>404</td>
            <td>
              <code>project_not_onboarded</code>
            </td>
            <td>The JWT issuer maps to a project with no Patiom record.</td>
          </tr>
          <tr>
            <td>404</td>
            <td>
              <code>not_found</code>
            </td>
            <td>Client id not found or owned by another user.</td>
          </tr>
          <tr>
            <td>409</td>
            <td>
              <code>project_not_ready</code>
            </td>
            <td>Finish onboarding before creating clients.</td>
          </tr>
          <tr>
            <td>429</td>
            <td>
              <code>rate_limited</code>
            </td>
            <td>Admin API limit is 120 requests/minute per user.</td>
          </tr>
          <tr>
            <td>502</td>
            <td>
              <code>supabase_error</code>
            </td>
            <td>The RPC failed upstream.</td>
          </tr>
          <tr>
            <td>503</td>
            <td>
              <code>project_misconfigured</code>
            </td>
            <td>Missing publishable key in the project record.</td>
          </tr>
        </tbody>
      </table>

      <DocNote title="Dashboard versus admin API" variant="info">
        Dashboard client CRUD uses the Supabase Management API and a Patiom-owned org
        identity. The admin API is for app backends acting as a project user. They share
        the same database RPCs and token endpoint but keep separate client ownership.
      </DocNote>
    </DocPage>
  );
}
