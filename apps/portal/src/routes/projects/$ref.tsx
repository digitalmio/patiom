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

function ProjectError() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
      <p className="eyebrow">Project</p>
      <h1 className="text-2xl font-medium tracking-[-0.03em]">Project not available</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        It may belong to another Supabase account, or it has not been connected yet.
      </p>
      <Button asChild>
        <Link to="/onboarding">Back to projects</Link>
      </Button>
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
