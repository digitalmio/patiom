import { createContext, useContext, type ReactNode } from "react";
import type { ProjectDetail } from "../server/types";

const ProjectContext = createContext<ProjectDetail | null>(null);

export function ProjectProvider({
  detail,
  children,
}: {
  detail: ProjectDetail;
  children: ReactNode;
}) {
  return <ProjectContext.Provider value={detail}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectDetail {
  const detail = useContext(ProjectContext);
  if (!detail) throw new Error("useProject must be used inside a project route.");
  return detail;
}
