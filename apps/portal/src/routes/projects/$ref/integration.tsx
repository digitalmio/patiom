import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { CopyField } from "@/components/copy-field";
import { useProject } from "@/components/project-context";
import { SnippetCard } from "@/components/snippet-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/projects/$ref/integration")({
  component: IntegrationPage,
});

function IntegrationPage() {
  const detail = useProject();

  const rls = `alter table public.items enable row level security;

create policy "patiom read items"
  on public.items
  for select
  to authenticated
  using (
    tenant_id = (auth.jwt() ->> 'tenant_id')
    and (auth.jwt() -> 'scopes') ? 'read:items'
  );`;

  const tokenSnippet = `curl -u "$CLIENT_ID:$CLIENT_SECRET" \\
  -H "content-type: application/x-www-form-urlencoded" \\
  --data "grant_type=client_credentials&scope=read:items" \\
  ${detail.issuer}/oauth/token`;

  const restSnippet = `curl "https://${detail.ref}.supabase.co/rest/v1/items?select=*" \\
  -H "apikey: ${detail.publishableKey}" \\
  -H "Authorization: Bearer $ACCESS_TOKEN"`;

  const nodeSnippet = `const response = await fetch("${detail.issuer}/oauth/token", {
  method: "POST",
  headers: {
    authorization: "Basic " + btoa(\`\${clientId}:\${clientSecret}\`),
    "content-type": "application/x-www-form-urlencoded",
  },
  body: new URLSearchParams({
    grant_type: "client_credentials",
    scope: "read:items",
  }),
});

const { access_token } = await response.json();`;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Supabase is already wired up</CardTitle>
          <CardDescription>
            Onboarding installed the schema and added this issuer as a Custom OIDC
            provider. You only need RLS policies and application code.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3 rounded-lg border border-success/20 bg-success-soft/60 px-4 py-3">
            <CheckCircle2 className="mt-0.5 size-4 text-success" />
            <div>
              <p className="text-sm font-medium text-success-foreground">
                Custom OIDC provider added
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-success-foreground/80">
                {detail.issuer}
              </p>
            </div>
          </div>
          <div className="mt-2">
            <CopyField label="Issuer" value={detail.issuer} />
            <CopyField
              label="Discovery"
              value={`${detail.issuer}/.well-known/openid-configuration`}
            />
            <CopyField label="JWKS" value={`${detail.issuer}/.well-known/jwks.json`} />
          </div>
        </CardContent>
      </Card>

      <SnippetCard
        title="1. Protect rows with RLS"
        description="Patiom tokens carry tenant_id, client_id, and scopes. Policies do the rest."
        code={rls}
      />

      <SnippetCard
        title="2. Exchange a client key for a token"
        description="Client credentials only. No user consent flow."
        code={tokenSnippet}
      />

      <SnippetCard
        title="3. Call Supabase directly"
        description="Use the publishable key, never the service-role key."
        code={restSnippet}
      />

      <SnippetCard
        title="Token request in Node"
        description="Works in any server runtime with fetch."
        code={nodeSnippet}
      />

      <Card>
        <CardHeader>
          <CardTitle>Claims in the JWT</CardTitle>
          <CardDescription>
            Supabase exposes these through <span className="font-mono text-[11px]">auth.jwt()</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 font-mono text-[11px] sm:grid-cols-2">
            {[
              ["iss", detail.issuer],
              ["sub", "owner user id (UUID)"],
              ["aud", "authenticated"],
              ["role", "authenticated"],
              ["tenant_id", detail.ref],
              ["client_id", "cli_…"],
              ["scopes", "array of granted scopes"],
              ["exp", "15 minutes after issue"],
            ].map(([claim, value]) => (
              <div key={claim} className="flex items-baseline gap-2 border-b border-border/60 py-1.5">
                <span className="w-20 shrink-0 text-muted-foreground">{claim}</span>
                <span className="min-w-0 truncate">{value}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
