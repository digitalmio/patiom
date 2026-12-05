import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/clients")({
  head: () => ({
    meta: [
      { title: "API clients · Patiom docs" },
      {
        name: "description",
        content: "Create, rotate, and revoke machine credentials.",
      },
    ],
  }),
  component: ClientsPage,
});

function ClientsPage() {
  return (
    <DocPage
      eyebrow="Use"
      title="API clients"
      description="A client is one machine identity: a client id, a secret, and a set of scopes. Create one per customer or service."
    >
      <h2>Create a client</h2>
      <p>
        In the dashboard: open your project → <strong>API clients</strong> →{" "}
        <strong>New client</strong>. Give it a name, the scopes it may request, and
        choose the Supabase Auth user it should act as. The user must already exist in
        the project; the picker links to Supabase Auth if you need to invite them. The
        secret is shown once and stored hashed in your Supabase database.
      </p>
      <p>
        A client is assigned to that Supabase user. Its tokens carry the user&apos;s{" "}
        <code>auth.uid()</code>, so existing RLS policies and application code keep
        working unchanged. The Patiom user remains the dashboard owner for listing,
        rotation, and revocation; the selected Supabase user is the token subject. No
        schema, RLS, or query changes are required.
      </p>
      <p>
        Scopes are free-form tokens such as <code>read:items</code> or{" "}
        <code>write:orders</code>. They are not enforced by Patiom beyond the subset rule;
        your RLS policies decide what each scope can do. A client can have up to 50 scopes,
        each up to 100 characters.
      </p>

      <DocNote title="Store the secret now" variant="warning">
        Patiom never stores the plaintext secret and cannot show it again. Put it in the
        customer&apos;s secret manager immediately. If it is lost, rotate the client.
      </DocNote>

      <h2>Admin API</h2>
      <p>
        If your app has its own control panel, it can create clients on behalf of the
        signed-in Supabase user. Send that user&apos;s access token to{" "}
        <code>https://api.patiom.run</code>. Never use a service-role key. Admin-API
        clients already act as that project user.
      </p>
      <CodeBlock
        title="Create a client"
        language="bash"
        code={`curl https://api.patiom.run/v1/clients \\
  -H "Authorization: Bearer $SUPABASE_USER_JWT" \\
  -H "content-type: application/json" \\
  -d '{"name":"Acme production","scopes":["read:items"]}'`}
      />
      <CodeBlock
        title="Response"
        language="json"
        code={`{
  "client_id": "cli_...",
  "client_secret": "zcs_..."
}`}
      />
      <p>
        The admin API verifies the Supabase user JWT against the project&apos;s JWKS. The
        client is owned by that project user, so each end-customer only sees their own
        credentials.
      </p>

      <h3>TypeScript SDK</h3>
      <p>
        The SDK wraps the admin API and takes a function that returns the current user
        token:
      </p>
      <CodeBlock
        title="SDK"
        language="ts"
        code={`import { createPatiomClient } from "@patiom/sdk";

const patiom = createPatiomClient({
  baseUrl: "https://api.patiom.run",
  getAccessToken: async () => {
    const { data } = await supabase.auth.getSession();
    return data.session!.access_token;
  },
});

const client = await patiom.createClient({
  name: "Acme production",
  scopes: ["read:items"],
});

console.log(client.client_id, client.client_secret);`}
      />

      <h2>Ownership paths</h2>
      <table>
        <thead>
          <tr>
            <th>Created in</th>
            <th>Owner</th>
            <th>Use it for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Dashboard</td>
            <td>Your Patiom organization</td>
            <td>Your own machine integrations, one client per customer or service.</td>
          </tr>
          <tr>
            <td>Admin API</td>
            <td>The signed-in Supabase project user</td>
            <td>
              Apps that let each end-customer create and manage their own credentials.
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Both paths use the same token endpoint and the same RPCs. A client created in one
        path does not appear in the other, but both work with RLS.
      </p>

      <h2>Rotate and revoke</h2>
      <p>
        <strong>Rotate</strong> replaces the secret and returns the new one once. The old
        secret stops working immediately. <strong>Revoke</strong> marks the client
        inactive; new token requests fail. Tokens already issued keep working until they
        expire at the project's configured lifetime (default 15 minutes).
      </p>
      <CodeBlock
        title="Rotate or revoke via the admin API"
        language="bash"
        code={`curl -X POST https://api.patiom.run/v1/clients/$CLIENT_ID/rotate \\
  -H "Authorization: Bearer $SUPABASE_USER_JWT"

curl -X DELETE https://api.patiom.run/v1/clients/$CLIENT_ID \\
  -H "Authorization: Bearer $SUPABASE_USER_JWT"`}
      />

      <h2>Usage stats</h2>
      <p>
        Every successful token exchange increments the client&apos;s{" "}
        <code>use_count</code>, updates <code>last_used_at</code>, and writes a{" "}
        <code>token_issued</code> audit row. The authenticated owner can read aggregate
        stats directly from the data plane:
      </p>
      <CodeBlock
        title="Token stats"
        language="bash"
        code={`curl "https://<project-ref>.supabase.co/rest/v1/rpc/patiom_token_stats" \
  -H "apikey: $SUPABASE_PUBLISHABLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_USER_JWT" \
  -H "content-type: application/json" \
  -d '{"p_days":30}'`}
      />
      <p>
        The response includes total tokens, active clients, the last issuance, daily
        counts, and the top clients for the period. The dashboard uses the same function.
      </p>

      <DocNote title="No long-lived tokens" variant="success">
        A short TTL bounds the damage from a leaked token. Supabase caches JWKS and
        has no per-token denylist, so revocation is enforced at the next token exchange.
      </DocNote>
    </DocPage>
  );
}
