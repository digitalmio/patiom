import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/tokens")({
  head: () => ({
    meta: [
      { title: "Token endpoint · Patiom docs" },
      {
        name: "description",
        content: "Exchange a client key for a short-lived Supabase JWT.",
      },
    ],
  }),
  component: TokensPage,
});

function TokensPage() {
  return (
    <DocPage
      eyebrow="Use"
      title="Exchange credentials for a token"
      description="The token endpoint implements OAuth 2.0 client_credentials. It returns a short-lived ES256 JWT that Supabase accepts. The lifetime defaults to 15 minutes and is configurable per project."
    >
      <h2>Endpoint</h2>
      <CodeBlock
        title="Token endpoint"
        language="text"
        code="POST https://<project-ref>.patiom.run/oauth/token
Content-Type: application/x-www-form-urlencoded"
      />
      <p>
        With <code>curl --data</code> or <code>--data-urlencode</code>, the{" "}
        <code>Content-Type</code> header is set automatically, so the examples below omit
        it.
      </p>

      <h2>Client authentication</h2>
      <p>Use either HTTP Basic or form fields:</p>
      <CodeBlock
        title="HTTP Basic"
        language="bash"
        code={`curl -u "$CLIENT_ID:$CLIENT_SECRET" \\
  --data "grant_type=client_credentials&scope=read:items" \\
  https://<project-ref>.patiom.run/oauth/token`}
      />
      <CodeBlock
        title="Form credentials"
        language="bash"
        code={`curl https://<project-ref>.patiom.run/oauth/token \\
  --data-urlencode "grant_type=client_credentials" \\
  --data-urlencode "client_id=$CLIENT_ID" \\
  --data-urlencode "client_secret=$CLIENT_SECRET" \\
  --data-urlencode "scope=read:items"`}
      />

      <h2>Scopes</h2>
      <p>
        <code>scope</code> is optional and space-separated. If omitted, the token gets
        every scope assigned to the client. If you request a scope the client does not
        have, the request fails with <code>invalid_scope</code> — Patiom never silently
        drops a scope.
      </p>

      <h2>Response</h2>
      <CodeBlock
        title="200 OK"
        language="json"
        code={`{
  "access_token": "<ES256 JWT>",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "read:items"
}`}
      />

      <p>
        <code>expires_in</code> is 900 by default. It reflects the project&apos;s
        configured access token lifetime (60–3600 seconds). The owner can change it
        under <strong>Settings</strong>; existing tokens keep their original expiry.
      </p>

      <h2>Token claims</h2>
      <table>
        <thead>
          <tr>
            <th>Claim</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>iss</code>
            </td>
            <td>
              <code>https://&lt;ref&gt;.patiom.run</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>aud</code>
            </td>
            <td>
              <code>authenticated</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>sub</code>
            </td>
            <td>
              The Supabase Auth user the client is assigned to. Dashboard clients
              use the selected user; admin-API clients use the project user.
            </td>
          </tr>
          <tr>
            <td>
              <code>role</code>
            </td>
            <td>
              <code>authenticated</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>tenant_id</code>
            </td>
            <td>The Supabase project ref.</td>
          </tr>
          <tr>
            <td>
              <code>client_id</code>
            </td>
            <td>The machine client id.</td>
          </tr>
          <tr>
            <td>
              <code>credential_type</code>
            </td>
            <td>
              <code>client_credentials</code>
            </td>
          </tr>
          <tr>
            <td>
              <code>scopes</code>
            </td>
            <td>Array of granted scopes.</td>
          </tr>
          <tr>
            <td>
              <code>scope</code>
            </td>
            <td>Space-delimited version of the same list.</td>
          </tr>
          <tr>
            <td>
              <code>email</code>
            </td>
            <td>
              The assigned Supabase user&apos;s email, when available.
            </td>
          </tr>
          <tr>
            <td>
              <code>exp</code>
            </td>
            <td>Project access token lifetime, default 15 minutes (60–3600 seconds).</td>
          </tr>
        </tbody>
      </table>

      <DocNote title="No refresh token" variant="info">
        Machine clients should request a new token when the old one is close to expiry.
        There is no refresh token and no consent flow. A token request is cheap; caching it
        for 10–14 minutes is usually enough.
      </DocNote>

      <h2>Node example</h2>
      <CodeBlock
        title="token.ts"
        language="ts"
        code={`const response = await fetch(
  "https://<project-ref>.patiom.run/oauth/token",
  {
    method: "POST",
    headers: {
      authorization:
        "Basic " + btoa(\`\${clientId}:\${clientSecret}\`),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: "read:items",
    }),
  },
);

if (!response.ok) throw new Error(await response.text());
const { access_token, expires_in } = await response.json();`}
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
            <td>Malformed body or missing grant type.</td>
          </tr>
          <tr>
            <td>400</td>
            <td>
              <code>invalid_scope</code>
            </td>
            <td>A requested scope is not assigned to the client.</td>
          </tr>
          <tr>
            <td>400</td>
            <td>
              <code>unsupported_grant_type</code>
            </td>
            <td>Only <code>client_credentials</code> is supported.</td>
          </tr>
          <tr>
            <td>401</td>
            <td>
              <code>invalid_client</code>
            </td>
            <td>Wrong client id or secret, or the client is revoked.</td>
          </tr>
          <tr>
            <td>403</td>
            <td>
              <code>project_not_ready</code>
            </td>
            <td>Finish onboarding for this project.</td>
          </tr>
          <tr>
            <td>404</td>
            <td>
              <code>project_not_onboarded</code>
            </td>
            <td>No project record for this issuer host.</td>
          </tr>
          <tr>
            <td>429</td>
            <td>
              <code>rate_limited</code>
            </td>
            <td>Token requests are limited to 120/minute per IP.</td>
          </tr>
          <tr>
            <td>503</td>
            <td>
              <code>project_misconfigured</code>
            </td>
            <td>The project record has no publishable key.</td>
          </tr>
        </tbody>
      </table>

      <h2>Discovery</h2>
      <p>
        The issuer publishes standard OIDC discovery and JWKS documents. Supabase reads
        them automatically when you add the provider.
      </p>
      <CodeBlock
        title="Discovery and JWKS"
        language="bash"
        code={`curl https://<project-ref>.patiom.run/.well-known/openid-configuration
curl https://<project-ref>.patiom.run/.well-known/jwks.json`}
      />
    </DocPage>
  );
}
