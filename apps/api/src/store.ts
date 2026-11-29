import type { ProjectRecord, Store } from "./types";

/** In-memory store for tests and local experiments. */
export class MemoryStore implements Store {
  private readonly projects = new Map<string, ProjectRecord>();

  constructor(initial: ProjectRecord[] = []) {
    for (const project of initial) this.projects.set(project.ref, project);
  }

  async getProject(ref: string): Promise<ProjectRecord | null> {
    return this.projects.get(ref) ?? null;
  }

  async putProject(project: ProjectRecord): Promise<void> {
    this.projects.set(project.ref, project);
  }

  async listProjects(): Promise<ProjectRecord[]> {
    return [...this.projects.values()];
  }
}
