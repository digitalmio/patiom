import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowRight, Check, Database, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getProjects, onboardProject } from "@/server/projects";

export const Route = createFileRoute("/onboarding")({
  loader: async () => {
    const projects = await getProjects();
    return { projects };
  },
  component: OnboardingPage,
});

function OnboardingPage() {
  const { session } = Route.useRouteContext();
  const { projects } = Route.useLoaderData();
  const router = useRouter();
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!session) return null;

  const connected = projects.filter((project) => project.registered);
  const available = projects.filter((project) => !project.registered);

  async function setup(ref: string) {
    setPendingRef(ref);
    setError(null);
    try {
      await onboardProject({ data: { ref } });
      await router.invalidate();
      await router.navigate({ to: "/projects/$ref", params: { ref } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect that project.");
    } finally {
      setPendingRef(null);
    }
  }

  return (
    <AppShell session={session}>
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow">Onboarding</p>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
          Connect a Supabase project
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Patiom installs one schema into your project, registers a custom OIDC issuer,
          and reads the publishable key. Clients and secrets stay in your Supabase
          database.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            ["Install schema", "zelko.* tables and RPCs"],
            ["Add OIDC issuer", "Supabase Custom OIDC provider"],
            ["Issue keys", "Per-customer client credentials"],
          ].map(([title, body], index) => (
            <div key={title} className="rounded-lg border bg-surface px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                0{index + 1}
              </p>
              <p className="mt-1 text-sm font-medium">{title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>

        {error ? (
          <Alert variant="destructive" className="mt-6">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {pendingRef ? (
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-signal-ring bg-signal-soft/60 px-4 py-3">
            <Loader2 className="mt-0.5 size-4 animate-spin text-signal" />
            <div>
              <p className="text-sm font-medium text-success-foreground">
                Setting up {pendingRef}
              </p>
              <p className="mt-0.5 text-xs text-success-foreground/80">
                Installing schema, adding the OIDC provider, and reading the publishable
                key. This usually takes a few seconds.
              </p>
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex items-center justify-between">
          <h2 className="text-lg font-medium tracking-[-0.02em]">
            {connected.length > 0 ? "Connected projects" : "Your projects"}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => router.invalidate()}>
            <RefreshCw />
            Refresh
          </Button>
        </div>

        {projects.length === 0 ? (
          <Card className="mt-3">
            <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <Database className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">No Supabase projects found</p>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                Create a project in the Supabase dashboard, then refresh this page.
              </p>
            </CardContent>
          </Card>
        ) : (
          <ul className="mt-3 border-t border-border/70">
            {[...connected, ...available].map((project) => (
              <li
                key={project.ref}
                className="flex flex-col gap-3 border-b border-border/70 px-1 py-4 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{project.name}</p>
                    <Badge variant={project.registered ? "success" : "outline"}>
                      {project.registered ? "connected" : project.status.toLowerCase()}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                    {project.ref}
                    {project.region ? ` · ${project.region}` : ""}
                  </p>
                </div>
                {project.registered ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/projects/$ref" params={{ ref: project.ref }}>
                      Open
                      <ArrowRight />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => setup(project.ref)}
                    disabled={pendingRef !== null}
                  >
                    {pendingRef === project.ref ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Check />
                    )}
                    Set up
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          Setup uses the Supabase Management API with your OAuth grant. It needs
          Projects read, Database write, Auth write, and Secrets read. You can revoke
          access from your Supabase organization at any time.
        </p>
      </div>
    </AppShell>
  );
}
