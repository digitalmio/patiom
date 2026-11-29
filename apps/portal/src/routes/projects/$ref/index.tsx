import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Fingerprint, KeyRound, RefreshCw, XCircle } from "lucide-react";
import { useState } from "react";
import { CopyField } from "@/components/copy-field";
import { useProject } from "@/components/project-context";
import { SnippetCard } from "@/components/snippet-card";
import { SummaryPanel } from "@/components/summary-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { checkIssuer } from "@/server/projects";

export const Route = createFileRoute("/projects/$ref/")({
  component: ProjectOverviewPage,
});

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="px-4 first:pl-0 last:pr-0">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-medium tracking-[-0.03em]">{value}</p>
    </div>
  );
}

function IssuerCheck({ ref }: { ref: string }) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkIssuer>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    try {
      setResult(await checkIssuer({ data: { ref } }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Issuer check failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={
              result?.ok
                ? "grid size-8 shrink-0 place-items-center rounded-full bg-success-soft"
                : "grid size-8 shrink-0 place-items-center rounded-full bg-muted"
            }
          >
            {result?.ok ? (
              <CheckCircle2 className="size-4 text-success" />
            ) : result ? (
              <XCircle className="size-4 text-destructive" />
            ) : (
              <RefreshCw className="size-4 text-muted-foreground" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {result?.ok
                ? "Issuer is live"
                : result
                  ? "Issuer check failed"
                  : "Issuer health check"}
            </p>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">
              {result
                ? `discovery ${result.discoveryStatus} · jwks ${result.jwksStatus} · ${result.latencyMs}ms`
                : "Discovery and JWKS respond over HTTPS."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {result ? <Badge variant={result.ok ? "success" : "destructive"}>
            {result.ok ? "pass" : "fail"}
          </Badge> : null}
          <Button variant="outline" size="sm" onClick={run} disabled={pending}>
            <RefreshCw className={pending ? "animate-spin" : ""} />
            {pending ? "Checking…" : "Run check"}
          </Button>
        </div>
      </CardContent>
      {error ? <CardContent className="pt-0 text-sm text-destructive">{error}</CardContent> : null}
    </Card>
  );
}

function ProjectOverviewPage() {
  const detail = useProject();
  const active = detail.clients.filter((client) => !client.revokedAt);
  const scopes = new Set(active.flatMap((client) => client.scopes));

  const tokenSnippet = `curl -u "$CLIENT_ID:$CLIENT_SECRET" \\
  -H "content-type: application/x-www-form-urlencoded" \\
  --data "grant_type=client_credentials&scope=read:items" \\
  ${detail.issuer}/oauth/token`;

  const restSnippet = `curl "https://${detail.ref}.supabase.co/rest/v1/your_table?select=*" \\
  -H "apikey: ${detail.publishableKey}" \\
  -H "Authorization: Bearer <access_token>"`;

  return (
    <div className="space-y-5">
      <IssuerCheck ref={detail.ref} />

      <SummaryPanel>
        <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center lg:p-5">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full border border-signal-ring bg-signal-soft">
              <Fingerprint className="size-5 text-signal" />
            </span>
            <div>
              <p className="text-sm font-medium">Machine identity is live</p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                Clients exchange their key and secret for a 15-minute Supabase JWT.
                Your database enforces RLS on every request.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x rounded-lg border bg-surface p-4">
            <Stat label="Clients" value={active.length} />
            <Stat label="Revoked" value={detail.clients.length - active.length} />
            <Stat label="Scopes" value={scopes.size} />
          </div>
        </div>
      </SummaryPanel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Issuer</CardTitle>
            <CardDescription>
              Add this as a Custom OIDC provider in Supabase Auth.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CopyField label="Issuer" value={detail.issuer} />
            <CopyField
              label="Discovery"
              value={`${detail.issuer}/.well-known/openid-configuration`}
            />
            <CopyField label="JWKS" value={`${detail.issuer}/.well-known/jwks.json`} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Supabase project</CardTitle>
            <CardDescription>
              The publishable key is safe for browser and CLI clients.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CopyField label="Project URL" value={detail.supabaseUrl} />
            <CopyField label="Publishable key" value={detail.publishableKey} />
            <CopyField label="Project ref" value={detail.ref} />
          </CardContent>
        </Card>
      </div>

      <SnippetCard
        title="Issue a token"
        description="Use the client ID and secret from the API clients page."
        code={tokenSnippet}
      />

      <SnippetCard
        title="Call Supabase directly"
        description="No proxy. Send the publishable key and the short-lived token."
        code={restSnippet}
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 border-b px-5 py-4">
          <div>
            <CardTitle>API clients</CardTitle>
            <CardDescription className="mt-1">
              One credential per customer or machine.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/projects/$ref/clients" params={{ ref: detail.ref }}>
              Manage
              <ArrowRight />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {detail.clients.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <KeyRound className="size-5 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No clients yet.</p>
              <Button size="sm" asChild>
                <Link to="/projects/$ref/clients" params={{ ref: detail.ref }}>
                  Create the first client
                </Link>
              </Button>
            </div>
          ) : (
            <ul>
              {detail.clients.slice(0, 5).map((client) => (
                <li
                  key={client.id}
                  className="flex items-center gap-4 border-b border-border/70 py-3 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{client.name}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                      {client.id}
                    </p>
                  </div>
                  <p className="hidden max-w-[16rem] truncate font-mono text-[10px] text-muted-foreground sm:block">
                    {client.scopes.join(" ") || "no scopes"}
                  </p>
                  <Badge variant={client.revokedAt ? "outline" : "success"}>
                    {client.revokedAt ? "revoked" : "active"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
