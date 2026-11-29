import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ProjectRecord, Store } from "./types";

/**
 * Tiny local persistence for the POC. Production uses KV or D1.
 * The file is gitignored.
 */
export class JsonStore implements Store {
  private loaded = false;
  private projects = new Map<string, ProjectRecord>();

  constructor(private readonly filePath: string) {}

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as ProjectRecord[];
      for (const project of parsed) this.projects.set(project.ref, project);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify([...this.projects.values()], null, 2), {
      mode: 0o600,
    });
  }

  async getProject(ref: string): Promise<ProjectRecord | null> {
    await this.load();
    return this.projects.get(ref) ?? null;
  }

  async putProject(project: ProjectRecord): Promise<void> {
    await this.load();
    this.projects.set(project.ref, project);
    await this.persist();
  }

  async listProjects(): Promise<ProjectRecord[]> {
    await this.load();
    return [...this.projects.values()];
  }
}
