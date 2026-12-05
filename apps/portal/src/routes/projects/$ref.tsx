import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ProjectProvider } from "@/components/project-context";
import { ProjectShell } from "@/components/project-shell";
import { Button } from "@/components/ui/button";
import { getProject, getProjects } from "@/server/projects";

export const Route = createFileRoute("/projects/$ref")({
  loader: async ({ params }) => {
    const [projects, detail] = await Promise.all([
      getProjects(),
      getProject({ data: { ref: params.ref } }),
    ]);
    return { projects, detail };
  },
  errorComponent: ProjectError,
  component: ProjectLayout,
});

function ProjectError({ error }: { error: unknown }) {
  const message =
    error instanceof Error
      ? error.message
      : "It may belong to another Patiom account, or the connection needs to be reauthorized.";
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
      <p className="eyebrow">Project</p>
      <h1 className="text-2xl font-medium tracking-[-0.03em]">Project not available</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button asChild>
          <Link to="/">Back to projects</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/connect">Reconnect Supabase</Link>
        </Button>
      </div>
    </div>
  );
}

function ProjectLayout() {
  const { session } = Route.useRouteContext();
  const { projects, detail } = Route.useLoaderData();

  if (!session) return null;

  return (
    <ProjectProvider detail={detail}>
      <ProjectShell session={session} detail={detail} projects={projects}>
        <Outlet />
      </ProjectShell>
    </ProjectProvider>
  );
}
