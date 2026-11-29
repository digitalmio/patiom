import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/docs/code-block";
import { DocNote } from "@/components/docs/doc-note";
import { DocPage } from "@/components/docs/doc-page";

export const Route = createFileRoute("/docs/troubleshooting")({
  head: () => ({
    meta: [
      { title: "Troubleshooting · Patiom docs" },
      {
        name: "description",
        content: "The errors you will actually hit, and what causes them.",
      },
    ],
  }),
  component: TroubleshootingPage,
});

function Row({ symptom, cause }: { symptom: string; cause: string }) {
  return (
    <tr>
      <td>{symptom}</td>
      <td>{cause}</td>
    </tr>
  );
}

function TroubleshootingPage() {
  return (
    <DocPage
      eyebrow="Reference"
      title="Troubleshooting"
      description="Start with the status code, then check the token, the issuer, and the policy — in that order."
    >
      <h2>Token endpoint</h2>
      <table>
        <thead>
          <tr>
            <th>Symptom</th>
            <th>Cause and fix</th>
          </tr>
        </thead>
        <tbody>
          <Row
            symptom="401 invalid_client"
            cause="Wrong client id or secret, or the client was revoked/rotated. Create a new secret with Rotate."
          />
          <Row
            symptom="400 invalid_scope"
            cause="You requested a scope that is not assigned to the client. Check the client's scope list; do not request scopes you did not grant."
          />
          <Row
            symptom="400 unsupported_grant_type"
            cause="Only client_credentials is supported. There is no authorization-code or refresh-token flow."
          />
          <Row
            symptom="404 project_not_onboarded"
            cause="The issuer host does not map to a project record. Check the URL uses <ref>.patiom.run and that onboarding completed."
          />
          <Row
            symptom="403 project_not_ready"
            cause="The project record exists but onboarding is incomplete. Open the dashboard and finish setup."
          />
          <Row
            symptom="429 rate_limited"
            cause="120 token requests/minute per IP. Cache tokens for 10–14 minutes instead of issuing one per request."
          />
        </tbody>
      </table>

      <h2>Supabase returns 401</h2>
      <ul>
        <li>
          Is the issuer URL in Supabase exactly the token&apos;s <code>iss</code>? A trailing
          slash or a different subdomain is enough to fail.
        </li>
        <li>
          Is the Custom OIDC provider added to <em>this</em> project, not another one?
        </li>
        <li>
          Does the project use asymmetric signing keys (ES256/RS256)? Legacy HS256 projects
          cannot verify external tokens safely.
        </li>
        <li>
          Did you send the <code>apikey</code> header? Third-Party Auth still requires the
          publishable key.
        </li>
        <li>
          Did you rotate the signing key? Supabase caches JWKS for up to about 30 minutes.
        </li>
      </ul>

      <h2>Supabase returns 200 with []</h2>
      <p>
        The token is valid; RLS rejected every row. Check the policy. This is the most
        common “it does not work” case.
      </p>
      <ul>
        <li>
          <code>auth.jwt() -&gt;&gt; &apos;tenant_id&apos;</code> must equal your row&apos;s
          tenant id.
        </li>
        <li>
          <code>(auth.jwt() -&gt; &apos;scopes&apos;) ? &apos;read:items&apos;</code> must
          match the exact scope string.
        </li>
        <li>
          The policy must target the <code>authenticated</code> role.
        </li>
      </ul>
      <CodeBlock
        title="Inspect the token"
        language="bash"
        code={`# paste the access token into a local decoder (no secret leaves your machine)
node -e 'const t=process.argv[1].split(".")[1]; console.log(JSON.stringify(JSON.parse(Buffer.from(t,"base64url")),null,2))' "$ACCESS_TOKEN"`}
      />

      <h2>Dashboard onboarding</h2>
      <table>
        <thead>
          <tr>
            <th>Symptom</th>
            <th>Cause and fix</th>
          </tr>
        </thead>
        <tbody>
          <Row
            symptom="403 from the Management API"
            cause="The OAuth app is missing projects:read, database:write, or auth:write. Update the scopes, revoke the grant, and sign in again."
          />
          <Row
            symptom="Could not identify your Supabase organization"
            cause="The selected organization has no projects, so Patiom cannot derive the owner. Create a project in that org and retry."
          />
          <Row
            symptom="Project not found after sign-in"
            cause="The project belongs to a different org, or adoption could not verify access. Sign in with the org that owns it."
          />
          <Row
            symptom="One last step: the publishable key"
            cause="The OAuth app has no secrets:read. Paste the publishable key from Project Settings → API Keys."
          />
          <Row
            symptom="Supabase rejected that key"
            cause="You pasted a secret/service-role key. Use the publishable key."
          />
        </tbody>
      </table>

      <h2>Issuer checks</h2>
      <CodeBlock
        title="Discovery and JWKS"
        language="bash"
        code={`curl -i https://<ref>.patiom.run/.well-known/openid-configuration
curl -i https://<ref>.patiom.run/.well-known/jwks.json`}
      />
      <p>
        A 404 means the host is not routed to the API or the project is not onboarded. A
        TLS failure usually means the wildcard DNS record or Cloudflare certificate is
        missing.
      </p>

      <DocNote title="Local DNS" variant="info">
        Your ISP resolver may cache an old NXDOMAIN for a new tenant. Check with a public
        resolver: <code>dig @1.1.1.1 +short &lt;ref&gt;.patiom.run</code>, or use{" "}
        <code>curl --resolve</code>.
      </DocNote>

      <h2>Still stuck?</h2>
      <p>
        Collect the response body, the status code, the issuer URL, and the token claims
        (without the token signature). Those four usually identify the problem. Do not send
        client secrets or refresh tokens.
      </p>
    </DocPage>
  );
}
