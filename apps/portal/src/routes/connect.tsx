import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/connect")({
  head: () => ({
    meta: [{ title: "Connect Supabase · Patiom" }],
  }),
  component: ConnectPage,
});

function ScopeRow({
  scope,
  access,
  children,
}: {
  scope: string;
  access: string;
  children: ReactNode;
}) {
  return (
    <div className="border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground/80">{scope}</span>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
          {access}
        </span>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function ConnectPage() {
  const { session } = Route.useRouteContext();
  if (!session) return null;

  return (
    <AppShell session={session}>
      <div className="mx-auto max-w-3xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to projects
        </Link>

        <p className="eyebrow mt-6">Connect</p>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
          Connect a Supabase organization
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Patiom asks for the minimum it needs to list your projects, install the
          schema, and add the OIDC provider. You can connect more than one
          organization, and the tokens stay in Patiom&apos;s D1 control plane.
        </p>

        <Card className="mt-8">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-signal" />
              <CardTitle className="text-base">What Patiom asks for</CardTitle>
            </div>
            <CardDescription>
              Supabase shows this on its consent screen. Nothing here is used to read
              your application data.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ScopeRow scope="Projects" access="read">
              List your Supabase projects so you can pick one. Patiom only calls
              GET /v1/projects; it does not create, delete, or change projects. If the
              consent screen shows read+write, the write half is unused.
            </ScopeRow>
            <ScopeRow scope="Database" access="write">
              Install the open-source{" "}
              <span className="font-mono text-[11px] text-foreground/75">patiom</span>{" "}
              schema once and call its functions when you create, rotate, or revoke a
              client. Its SQL only targets that schema; it does not copy or export
              application tables.
            </ScopeRow>
            <ScopeRow scope="Auth" access="write">
              Add one Custom OIDC provider so Supabase trusts Patiom&apos;s short-lived
              JWTs. Patiom does not read users, passwords, or sessions.
            </ScopeRow>
            <ScopeRow scope="Secrets" access="optional read">
              Read the project&apos;s publishable key. If you don&apos;t grant it, Patiom
              asks you to paste the key during setup. It only reads the publishable
              entry; secret keys are never stored or used.
            </ScopeRow>
          </CardContent>
        </Card>

        <div className="mt-5 rounded-lg border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
          We never ask for your database password, service-role key, or user passwords.
          Client secrets are generated in your database and never stored by Patiom.
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button asChild size="lg">
            <a href="/api/connect/start">
              Continue to Supabase
              <ArrowRight />
            </a>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link to="/">Cancel</Link>
          </Button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Need the full permission notes?{" "}
          <Link
            to="/permissions"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Read them here
          </Link>
          .
        </p>
      </div>
    </AppShell>
  );
}
