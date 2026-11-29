import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowRight, Database, Plus, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getProjects } from "@/server/projects";

export const Route = createFileRoute("/")({
  loader: async () => ({ projects: await getProjects() }),
  component: ProjectsHome,
});

function ProjectsHome() {
  const { session } = Route.useRouteContext();
  const { projects } = Route.useLoaderData();
  const router = useRouter();

  if (!session) return null;

  const connected = projects.filter((project) => project.registered);
  const available = projects.filter((project) => !project.registered);
  const noSupabaseProjects = projects.length === 0;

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
          <Button asChild>
            <Link to="/onboarding">
              <Plus />
              Connect project
            </Link>
          </Button>
        </div>
      </div>

      {connected.length === 0 ? (
        <Card className="mt-8">
          <CardContent className="flex flex-col items-start gap-4 px-6 py-10 sm:px-8">
            <span className="grid size-10 place-items-center rounded-full border bg-surface">
              <Database className="size-4 text-muted-foreground" />
            </span>
            <div>
              <p className="text-base font-medium">
                {noSupabaseProjects
                  ? "No Supabase projects found"
                  : "No projects connected yet"}
              </p>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                {noSupabaseProjects
                  ? "Create a project in the Supabase dashboard, then refresh this page."
                  : "Patiom installs a small schema, adds a Custom OIDC provider, and lets you issue short-lived machine tokens."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {noSupabaseProjects ? (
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
              ) : (
                <Button asChild>
                  <Link to="/onboarding">
                    <Plus />
                    Connect a project
                  </Link>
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
              <Link
                to="/onboarding"
                className="font-medium text-foreground underline underline-offset-4"
              >
                Connect one
              </Link>
            </p>
          ) : null}
        </section>
      )}
    </AppShell>
  );
}
