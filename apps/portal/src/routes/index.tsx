import {
  createFileRoute,
  Link,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Database, Plus, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ConnectProjectDialog } from "@/components/connect-project-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getConnections, getProjects } from "@/server/projects";

export const Route = createFileRoute("/")({
  loader: async () => ({
    projects: await getProjects(),
    connections: await getConnections(),
  }),
  component: ProjectsHome,
});

function ProjectsHome() {
  const { session } = Route.useRouteContext();
  const { projects, connections } = Route.useLoaderData();
  const search = useRouterState({ select: (state) => state.location.search }) as Record<
    string,
    unknown
  >;
  const connectedOrg =
    typeof search.connected === "string" ? search.connected : undefined;
  const connectError =
    typeof search.connect_error === "string" ? search.connect_error : undefined;
  const router = useRouter();
  const [connectOpen, setConnectOpen] = useState(false);
  const hasConnection = connections.length > 0;
  const reauthConnections = connections.filter(
    (connection) => connection.status === "reauth_required",
  );

  if (!session) return null;

  const connected = projects.filter((project) => project.registered);
  const available = projects.filter((project) => !project.registered);
  const noSupabaseProjects = hasConnection && projects.length === 0;
  const totalClients = connected.reduce((sum, project) => sum + project.clientCount, 0);
  const totalTokens = connected.reduce((sum, project) => sum + project.tokens7d, 0);
  const totalActive = connected.reduce((sum, project) => sum + project.activeClients7d, 0);

  return (
    <AppShell session={session}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Projects</p>
          <h1 className="mt-3 text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
            Your projects
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Connect a Supabase project, then issue machine credentials from it. Client
            data and secrets stay in the project.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => router.invalidate()}>
            <RefreshCw />
            Refresh
          </Button>
          <Button onClick={() => setConnectOpen(true)}>
            <Plus />
            Connect project
          </Button>
        </div>
      </div>

      {connectedOrg ? (
        <div className="mt-6 flex items-start gap-3 rounded-lg border bg-muted/40 px-4 py-3">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-signal" />
          <p className="text-sm leading-relaxed">
            Connected Supabase organization{" "}
            <span className="font-mono">{connectedOrg}</span>. Its projects are listed
            below.
          </p>
        </div>
      ) : null}
      {connectError ? (
        <Alert variant="destructive" className="mt-6">
          <AlertDescription>{connectError}</AlertDescription>
        </Alert>
      ) : null}
      {reauthConnections.length > 0 ? (
        <Alert variant="destructive" className="mt-6">
          <AlertDescription>
            Patiom could not refresh the Supabase connection for{" "}
            <span className="font-mono">
              {reauthConnections.map((connection) => connection.orgSlug).join(", ")}
            </span>
            .{" "}
            <a
              href="/connect"
              className="font-medium underline underline-offset-4"
            >
              Reconnect Supabase
            </a>
            .
          </AlertDescription>
        </Alert>
      ) : null}

      {connected.length > 0 ? (
        <div className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-night p-5 text-white sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                Usage · last 7 days
              </p>
              <p className="mt-2 text-3xl font-medium tracking-[-0.03em]">
                {totalTokens.toLocaleString()}{" "}
                <span className="text-base font-normal text-white/50">tokens issued</span>
              </p>
            </div>
            <div className="flex gap-6 sm:gap-10">
              {[
                ["Projects", connected.length],
                ["Clients", totalClients],
                ["Active clients", totalActive],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                    {label}
                  </p>
                  <p className="mt-1 text-xl font-medium">{value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {connected.length === 0 ? (
        <Card className="mt-8">
          <CardContent className="flex flex-col items-start gap-4 px-6 py-10 sm:px-8">
            <span className="grid size-10 place-items-center rounded-full border bg-surface">
              <Database className="size-4 text-muted-foreground" />
            </span>
            <div>
              <p className="text-base font-medium">
                {!hasConnection
                  ? "Connect your Supabase account"
                  : noSupabaseProjects
                    ? "No Supabase projects found"
                    : "No projects connected yet"}
              </p>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                {!hasConnection
                  ? "Patiom needs permission to list your Supabase projects. You can connect more than one organization later."
                  : noSupabaseProjects
                    ? "Create a project in the Supabase dashboard, then refresh this page."
                    : "Patiom installs a small schema, adds a Custom OIDC provider, and lets you issue short-lived machine tokens."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!hasConnection ? (
                <Button asChild>
                  <a href="/connect">
                    Connect Supabase
                    <ArrowRight />
                  </a>
                </Button>
              ) : noSupabaseProjects ? (
                <>
                  <Button asChild>
                    <a
                      href="https://supabase.com/dashboard/projects"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Supabase
                      <ArrowRight />
                    </a>
                  </Button>
                  <Button variant="outline" asChild>
                    <a href="/connect">Reconnect Supabase</a>
                  </Button>
                </>
              ) : (
                <Button onClick={() => setConnectOpen(true)}>
                  <Plus />
                  Connect a project
                </Button>
              )}
              <Button variant="outline" asChild>
                <a href="/docs">Read the docs</a>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <section className="mt-8">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-medium tracking-[-0.02em]">Connected</h2>
            <p className="text-xs text-muted-foreground">
              {connected.length} project{connected.length === 1 ? "" : "s"}
            </p>
          </div>
          <ul className="mt-3 border-t border-border/70">
            {connected.map((project) => (
              <li
                key={project.ref}
                className="flex flex-col gap-3 border-b border-border/70 px-1 py-4 sm:flex-row sm:items-center sm:gap-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{project.name}</p>
                    <Badge variant={project.status === "ready" ? "success" : "warning"}>
                      {project.status}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                    {project.ref}
                    {project.region ? ` · ${project.region}` : ""}
                    {" · "}
                    {project.issuer.replace(/^https?:\/\//, "")}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    {project.clientCount} client{project.clientCount === 1 ? "" : "s"} ·{" "}
                    {project.tokens7d.toLocaleString()} token
                    {project.tokens7d === 1 ? "" : "s"} (7d)
                  </p>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/projects/$ref" params={{ ref: project.ref }}>
                    Open
                    <ArrowRight />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          {available.length > 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              {available.length} more Supabase project
              {available.length === 1 ? "" : "s"} available.{" "}
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Connect one
              </button>
            </p>
          ) : null}
        </section>
      )}

      <ConnectProjectDialog
        projects={projects}
        hasConnection={hasConnection}
        open={connectOpen}
        onOpenChange={setConnectOpen}
      />
    </AppShell>
  );
}
