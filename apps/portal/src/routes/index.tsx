import { createFileRoute, redirect } from "@tanstack/react-router";
import { getProjects } from "@/server/projects";

export const Route = createFileRoute("/")({
  loader: async () => {
    const projects = await getProjects();
    const first = projects.find((project) => project.registered);
    if (!first) throw redirect({ to: "/onboarding" });
    throw redirect({ to: "/projects/$ref", params: { ref: first.ref } });
  },
  component: () => null,
});
